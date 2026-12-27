/*****
 License
 --------------
 Copyright © 2020-2024 Mojaloop Foundation
 The Mojaloop files are made available by the Mojaloop Foundation under the Apache License, Version 2.0 (the "License") and you may not use these files except in compliance with the License. You may obtain a copy of the License at

 http://www.apache.org/licenses/LICENSE-2.0

 Unless required by applicable law or agreed to in writing, the Mojaloop files are distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See the License for the specific language governing permissions and limitations under the License.

 Contributors
 --------------
 This is the official list of the Mojaloop project contributors for this file.
 Names of the original copyright holders (individuals or organizations)
 should be listed with a '*' in the first column. People who have
 contributed from an organization can be listed under the organization
 that actually holds the copyright for their contributions (see the
 Mojaloop Foundation for an example). Those individuals should have
 their names indented and be marked with a '-'. Email address can be added
 optionally within square brackets <email>.

  * Mojaloop Foundation
  - Name Surname <name.surname@mojaloop.io>

  * ModusBox
  - Georgi Georgiev <georgi.georgiev@modusbox.com>
  - Rajiv Mothilal <rajiv.mothilal@modusbox.com>

  - Kanaiya Thacker <24607759+kanaiyathacker1980@users.noreply.github.com> [Assisted by Claude Opus 5.6]

  --------------
  ******/
'use strict'

/**
 * @module src/handlers/timeout
 */

const CronJob = require('cron').CronJob
const Enum = require('@mojaloop/central-services-shared').Enum
const Utility = require('@mojaloop/central-services-shared').Util
const Producer = require('@mojaloop/central-services-stream').Util.Producer
const ErrorHandler = require('@mojaloop/central-services-error-handling')
const EventSdk = require('@mojaloop/event-sdk')
const Metrics = require('@mojaloop/central-services-metrics')

const Config = require('../../lib/config')
const TimeoutService = require('../../domain/timeout')
const rethrow = require('../../shared/rethrow')
const { getPositionTopic } = require('../../shared/positionTopic')
const { createLock } = require('../../lib/distLock')
const { logger } = require('../../shared/logger')
const { TIMEOUT_HANDLER_DIST_LOCK_KEY } = require('../../shared/constants')

const { Kafka, resourceVersions } = Utility
const { Action, Type } = Enum.Events.Event
const log = logger.child({ context: 'CL_TOH' })

let timeoutJob
let isRegistered
let running = false

let distLock
const distLockEnabled = Config.HANDLERS_TIMEOUT?.DIST_LOCK?.enabled === true
const distLockKey = TIMEOUT_HANDLER_DIST_LOCK_KEY
const distLockTtl = Config.HANDLERS_TIMEOUT?.DIST_LOCK?.lockTimeout || 10000
const distLockAcquireTimeout = Config.HANDLERS_TIMEOUT?.DIST_LOCK?.acquireTimeout || 5000

/**
 * Processes timedOut transfers
 *
 * @param {TimedOutTransfer[]} transferTimeoutList
 * @returns {Promise<void>}
 */
const _processTimedOutTransfers = async (transferTimeoutList) => {
  const fspiopError = createFSPIOPTimeoutError()
  if (!Array.isArray(transferTimeoutList)) {
    transferTimeoutList = [
      { ...transferTimeoutList }
    ]
  }
  log.verbose(`processing ${transferTimeoutList.length} timed out transfers...`)

  for (const TT of transferTimeoutList) {
    // The listing returns a transfer with no position change once, with no account. A transfer in
    // RESERVED_TIMEOUT must have one: without it there is nothing to release and no key to order the
    // message with that account's other messages.
    if (TT.transferStateId === Enum.Transfers.TransferInternalState.RESERVED_TIMEOUT && TT.effectedParticipantCurrencyId == null) {
      log.error(`timed out transfer in RESERVED_TIMEOUT has no position change, not sent - transferId: ${TT.transferId}`)
      continue
    }
    const span = EventSdk.Tracer.createSpan('cl_transfer_timeout')
    try {
      const state = Utility.StreamingProtocol.createEventState(Enum.Events.EventStatus.FAILURE.status, fspiopError.errorInformation.errorCode, fspiopError.errorInformation.errorDescription)
      const metadata = Utility.StreamingProtocol.createMetadataWithCorrelatedEvent(TT.transferId, Enum.Kafka.Topics.NOTIFICATION, Action.TIMEOUT_RECEIVED, state)
      const destination = TT.externalPayerName || TT.payerFsp
      const source = TT.externalPayeeName || TT.payeeFsp
      const headers = Utility.Http.SwitchDefaultHeaders(destination, Enum.Http.HeaderResources.TRANSFERS, Config.HUB_NAME, resourceVersions[Enum.Http.HeaderResources.TRANSFERS].contentVersion)
      const message = Utility.StreamingProtocol.createMessage(TT.transferId, destination, source, metadata, headers, fspiopError, { id: TT.transferId }, `application/vnd.interoperability.${Enum.Http.HeaderResources.TRANSFERS}+json;version=${resourceVersions[Enum.Http.HeaderResources.TRANSFERS].contentVersion}`)
      // Pass payer and payee names to the context for notification functionality
      message.content.context = {
        payer: TT.externalPayerName || TT.payerFsp,
        payee: TT.externalPayeeName || TT.payeeFsp
      }

      span.setTags(Utility.EventFramework.getTransferSpanTags({ payload: message.content.payload, headers }, Type.TRANSFER, Action.TIMEOUT_RECEIVED))
      await span.audit({
        state,
        metadata,
        headers,
        message
      }, EventSdk.AuditEventAction.start)

      if (TT.bulkTransferId === null) { // regular transfer
        if (TT.transferStateId === Enum.Transfers.TransferInternalState.EXPIRED_PREPARED) {
          message.from = Config.HUB_NAME
          // event & type set above when `const metadata` is initialized to NOTIFICATION / TIMEOUT_RECEIVED
          await Kafka.produceGeneralMessage(
            Config.KAFKA_CONFIG,
            Producer,
            Enum.Kafka.Topics.NOTIFICATION,
            Action.TIMEOUT_RECEIVED,
            message,
            state,
            null,
            span
          )
        } else if (TT.transferStateId === Enum.Transfers.TransferInternalState.RESERVED_TIMEOUT) {
          message.from = Config.HUB_NAME
          message.metadata.event.type = Type.POSITION
          message.metadata.event.action = Action.TIMEOUT_RESERVED
          // Key position timeouts with payer account id
          await Kafka.produceGeneralMessage(
            Config.KAFKA_CONFIG,
            Producer,
            Enum.Kafka.Topics.POSITION,
            Action.TIMEOUT_RESERVED,
            message,
            state,
            TT.effectedParticipantCurrencyId?.toString(),
            span,
            getPositionTopic()
          )
        }
      } else { // individual transfer from a bulk
        if (TT.transferStateId === Enum.Transfers.TransferInternalState.EXPIRED_PREPARED) {
          message.from = Config.HUB_NAME
          message.metadata.event.type = Type.BULK_PROCESSING
          message.metadata.event.action = Action.BULK_TIMEOUT_RECEIVED
          await Kafka.produceGeneralMessage(
            Config.KAFKA_CONFIG,
            Producer,
            Type.BULK_PROCESSING,
            Action.BULK_TIMEOUT_RECEIVED,
            message,
            state,
            null,
            span
          )
        } else if (TT.transferStateId === Enum.Transfers.TransferInternalState.RESERVED_TIMEOUT) {
          message.metadata.event.type = Type.POSITION
          message.metadata.event.action = Action.BULK_TIMEOUT_RESERVED
          // Key position timeouts with payer account id.
          // Assumes a bulk has no FX: the payer's account is then the account holding the reservation
          // (effectedParticipantCurrencyId). The batch position handler releases from the account in the key,
          // so if bulk ever supports FX, key by effectedParticipantCurrencyId as for a regular transfer.
          await Kafka.produceGeneralMessage(
            Config.KAFKA_CONFIG,
            Producer,
            Enum.Kafka.Topics.POSITION,
            Action.BULK_TIMEOUT_RESERVED,
            message,
            state,
            TT.payerParticipantCurrencyId?.toString(),
            span,
            getPositionTopic()
          )
        }
      }
    } catch (err) {
      log.error('error in _processTimedOutTransfers:', err)
      const fspiopError = ErrorHandler.Factory.reformatFSPIOPError(err)
      const state = new EventSdk.EventStateMetadata(EventSdk.EventStatusType.failed, fspiopError.apiErrorCode.code, fspiopError.apiErrorCode.message)
      await span.error(fspiopError, state)
      await span.finish(fspiopError.message, state)
      countAndRethrow(fspiopError, { operation: '_processTimedOutTransfers' })
    } finally {
      if (!span.isFinished) {
        await span.finish()
      }
    }
  }
}

/**
 * Processes forwarded transfers
 *
 * @param {ForwardedTransfer[]} transferForwardedList
 * @returns {Promise<void>}
 */
const _processForwardedTransfers = async (transferForwardedList) => {
  const fspiopError = createFSPIOPTimeoutError()
  if (!Array.isArray(transferForwardedList)) {
    transferForwardedList = [
      { ...transferForwardedList }
    ]
  }
  log.verbose(`processing ${transferForwardedList.length} forwarded timed out transfers...`)

  for (const TF of transferForwardedList) {
    try {
      const state = Utility.StreamingProtocol.createEventState(Enum.Events.EventStatus.FAILURE.status, fspiopError.errorInformation.errorCode, fspiopError.errorInformation.errorDescription)
      const metadata = Utility.StreamingProtocol.createMetadataWithCorrelatedEvent(TF.transferId, Enum.Kafka.Topics.NOTIFICATION, Action.GET, state)
      const destination = TF.externalPayeeName || TF.payeeFsp
      const source = TF.externalPayerName || TF.payerFsp
      const headers = Utility.Http.SwitchDefaultHeaders(destination, Enum.Http.HeaderResources.TRANSFERS, source, resourceVersions[Enum.Http.HeaderResources.TRANSFERS].contentVersion)
      const message = Utility.StreamingProtocol.createMessage(
        TF.transferId,
        destination,
        source,
        metadata,
        headers,
        // Important that payload is empty for GET is falsy/empty object
        null,
        { id: TF.transferId },
        `application/vnd.interoperability.${Enum.Http.HeaderResources.TRANSFERS}+json;version=${resourceVersions[Enum.Http.HeaderResources.TRANSFERS].contentVersion}`)

      if (TF.transferStateId === Enum.Transfers.TransferInternalState.RESERVED_FORWARDED) {
        message.from = Config.HUB_NAME
        await Kafka.produceGeneralMessage(
          Config.KAFKA_CONFIG,
          Producer,
          Enum.Kafka.Topics.NOTIFICATION,
          Action.GET,
          message,
          state,
          null,
          null
        )
        await TimeoutService.incrementForwardedAttemptCount(TF.transferId)
      }
    } catch (err) {
      log.error('error in _processForwardedTransfers:', err)
      const fspiopError = ErrorHandler.Factory.reformatFSPIOPError(err)
      countAndRethrow(fspiopError, { operation: '_processForwardedTransfers' })
    }
  }
}

/**
 * Processes forwarded fxTransfers
 *
 * @param {ForwardedFxTransfer[]} fxTransferForwardedList
 * @returns {Promise<void>}
 */
const _processFxForwardedTransfers = async (fxTransferForwardedList) => {
  const fspiopError = createFSPIOPTimeoutError()
  if (!Array.isArray(fxTransferForwardedList)) {
    fxTransferForwardedList = [
      { ...fxTransferForwardedList }
    ]
  }
  log.verbose(`processing ${fxTransferForwardedList.length} forwarded timed out fxTransfers...`)

  for (const FTF of fxTransferForwardedList) {
    try {
      const state = Utility.StreamingProtocol.createEventState(Enum.Events.EventStatus.FAILURE.status, fspiopError.errorInformation.errorCode, fspiopError.errorInformation.errorDescription)
      const metadata = Utility.StreamingProtocol.createMetadataWithCorrelatedEvent(FTF.commitRequestId, Enum.Kafka.Topics.NOTIFICATION, Action.FX_GET, state)
      const destination = FTF.externalCounterPartyFspName || FTF.counterPartyFsp
      const source = FTF.externalInitiatingFspName || FTF.initiatingFsp
      const headers = Utility.Http.SwitchDefaultHeaders(destination, Enum.Http.HeaderResources.FX_TRANSFERS, source, resourceVersions[Enum.Http.HeaderResources.FX_TRANSFERS].contentVersion)
      const message = Utility.StreamingProtocol.createMessage(
        FTF.commitRequestId,
        destination,
        source,
        metadata,
        headers,
        // Important that payload is empty for GET is falsy/empty object
        null,
        { id: FTF.commitRequestId },
        `application/vnd.interoperability.${Enum.Http.HeaderResources.FX_TRANSFERS}+json;version=${resourceVersions[Enum.Http.HeaderResources.FX_TRANSFERS].contentVersion}`)

      if (FTF.transferStateId === Enum.Transfers.TransferInternalState.RESERVED_FORWARDED) {
        message.from = Config.HUB_NAME
        await Kafka.produceGeneralMessage(
          Config.KAFKA_CONFIG,
          Producer,
          Enum.Kafka.Topics.NOTIFICATION,
          Action.FX_GET,
          message,
          state,
          null,
          null
        )
        await TimeoutService.incrementForwardedAttemptCount(FTF.commitRequestId, true)
      }
    } catch (err) {
      log.error('error in _processFxForwardedTransfers:', err)
      const fspiopError = ErrorHandler.Factory.reformatFSPIOPError(err)
      countAndRethrow(fspiopError, { operation: '_processFxForwardedTransfers' })
    }
  }
}

/**
 * Processes timedOut fxTransfers
 *
 * @param {TimedOutFxTransfer[]} fxTransferTimeoutList
 */
const _processFxTimedOutTransfers = async (fxTransferTimeoutList) => {
  const fspiopError = createFSPIOPTimeoutError()
  if (!Array.isArray(fxTransferTimeoutList)) {
    fxTransferTimeoutList = [
      { ...fxTransferTimeoutList }
    ]
  }
  log.verbose(`processing ${fxTransferTimeoutList.length} timed out fxTransfers...`)

  for (const fTT of fxTransferTimeoutList) {
    // As for transfers: an fxTransfer in RESERVED_TIMEOUT must have a position change to release.
    if (fTT.transferStateId === Enum.Transfers.TransferInternalState.RESERVED_TIMEOUT && fTT.effectedParticipantCurrencyId == null) {
      log.error(`timed out fxTransfer in RESERVED_TIMEOUT has no position change, not sent - commitRequestId: ${fTT.commitRequestId}`)
      continue
    }
    const span = EventSdk.Tracer.createSpan('cl_fx_transfer_timeout')
    try {
      const state = Utility.StreamingProtocol.createEventState(Enum.Events.EventStatus.FAILURE.status, fspiopError.errorInformation.errorCode, fspiopError.errorInformation.errorDescription)
      const metadata = Utility.StreamingProtocol.createMetadataWithCorrelatedEvent(fTT.commitRequestId, Enum.Kafka.Topics.NOTIFICATION, Action.FX_TIMEOUT_RECEIVED, state)
      const destination = fTT.externalInitiatingFspName || fTT.initiatingFsp
      const source = fTT.externalCounterPartyFspName || fTT.counterPartyFsp
      const headers = Utility.Http.SwitchDefaultHeaders(destination, Enum.Http.HeaderResources.FX_TRANSFERS, Config.HUB_NAME, resourceVersions[Enum.Http.HeaderResources.FX_TRANSFERS].contentVersion)
      const message = Utility.StreamingProtocol.createMessage(fTT.commitRequestId, destination, source, metadata, headers, fspiopError, { id: fTT.commitRequestId }, `application/vnd.interoperability.${Enum.Http.HeaderResources.FX_TRANSFERS}+json;version=${resourceVersions[Enum.Http.HeaderResources.FX_TRANSFERS].contentVersion}`)
      // Pass payer and payee names to the context for notification functionality
      message.content.context = {
        payer: fTT.externalInitiatingFspName || fTT.initiatingFsp,
        payee: fTT.externalCounterPartyFspName || fTT.counterPartyFsp
      }

      span.setTags(Utility.EventFramework.getTransferSpanTags({ payload: message.content.payload, headers }, Type.FX_TRANSFER, Action.TIMEOUT_RECEIVED))
      await span.audit({
        state,
        metadata,
        headers,
        message
      }, EventSdk.AuditEventAction.start)

      if (fTT.transferStateId === Enum.Transfers.TransferInternalState.EXPIRED_PREPARED) {
        message.from = Config.HUB_NAME
        // event & type set above when `const metadata` is initialized to NOTIFICATION / FX_TIMEOUT_RECEIVED
        await Kafka.produceGeneralMessage(
          Config.KAFKA_CONFIG,
          Producer,
          Enum.Kafka.Topics.NOTIFICATION,
          Action.FX_TIMEOUT_RECEIVED,
          message,
          state,
          null,
          span
        )
      } else if (fTT.transferStateId === Enum.Transfers.TransferInternalState.RESERVED_TIMEOUT) {
        message.from = Config.HUB_NAME
        message.metadata.event.type = Type.POSITION
        message.metadata.event.action = Action.FX_TIMEOUT_RESERVED
        // Key position timeouts with payer account id
        await Kafka.produceGeneralMessage(
          Config.KAFKA_CONFIG,
          Producer,
          Enum.Kafka.Topics.POSITION,
          Action.FX_TIMEOUT_RESERVED,
          message,
          state,
          fTT.effectedParticipantCurrencyId?.toString(),
          span,
          getPositionTopic()
        )
      }
    } catch (err) {
      log.error('error in _processFxTimedOutTransfers:', err)
      const fspiopError = ErrorHandler.Factory.reformatFSPIOPError(err)
      const state = new EventSdk.EventStateMetadata(EventSdk.EventStatusType.failed, fspiopError.apiErrorCode.code, fspiopError.apiErrorCode.message)
      await span.error(fspiopError, state)
      await span.finish(fspiopError.message, state)
      countAndRethrow(fspiopError, { operation: '_processFxTimedOutTransfers' })
    } finally {
      if (!span.isFinished) {
        await span.finish()
      }
    }
  }
}

/**
  * @function TransferTimeoutHandler
  *
  * @async
  * @description This is the consumer callback function that gets registered to a cron job.
  *
  * ... called to validate/insert ...
  *
  * @param {error} error - error thrown if something fails within Cron
  */
const timeout = async () => {
  if (running) return

  let isAcquired
  try {
    isAcquired = await acquireLock()
    if (!isAcquired) return

    running = true

    const timeoutSegment = await TimeoutService.getTimeoutSegment()
    const intervalMin = timeoutSegment ? timeoutSegment.value : 0
    const segmentId = timeoutSegment ? timeoutSegment.segmentId : 0
    const cleanup = await TimeoutService.cleanupTransferTimeout()
    const latestTransferStateChange = await TimeoutService.getLatestTransferStateChange()

    const fxTimeoutSegment = await TimeoutService.getFxTimeoutSegment()
    const intervalMax = (latestTransferStateChange && parseInt(latestTransferStateChange.transferStateChangeId)) || 0
    const fxIntervalMin = fxTimeoutSegment ? fxTimeoutSegment.value : 0
    const fxSegmentId = fxTimeoutSegment ? fxTimeoutSegment.segmentId : 0
    const fxCleanup = await TimeoutService.cleanupFxTransferTimeout()
    const latestFxTransferStateChange = await TimeoutService.getLatestFxTransferStateChange()
    const fxIntervalMax = (latestFxTransferStateChange && parseInt(latestFxTransferStateChange.fxTransferStateChangeId)) || 0

    const { transferTimeoutList, fxTransferTimeoutList } = await TimeoutService.timeoutExpireReserved(segmentId, intervalMin, intervalMax, fxSegmentId, fxIntervalMin, fxIntervalMax)

    const { transferForwardedList, fxTransferForwardedList } = await TimeoutService.reservedForwardedTransfers(intervalMin, intervalMax, fxIntervalMin, fxIntervalMax, Config.HANDLERS_TIMEOUT_FORWARDED_MAX_ATTEMPTS)

    transferTimeoutList && await _processTimedOutTransfers(transferTimeoutList)
    fxTransferTimeoutList && await _processFxTimedOutTransfers(fxTransferTimeoutList)

    transferForwardedList && await _processForwardedTransfers(transferForwardedList)
    fxTransferForwardedList && await _processFxForwardedTransfers(fxTransferForwardedList)

    return {
      intervalMin,
      cleanup,
      intervalMax,
      fxIntervalMin,
      fxCleanup,
      fxIntervalMax,
      transferTimeoutList,
      fxTransferTimeoutList,
      transferForwardedList,
      fxTransferForwardedList
    }
  } catch (err) {
    log.error('error in timeout:', err)
    countAndRethrow(err, { operation: 'timeoutHandler' })
  } finally {
    if (isAcquired) await releaseLock()
  }
}

/**
  * @function isRunning
  *
  * @description Function to determine if the timeoutJob is running
  *
  * @returns {boolean} Returns true if the timeoutJob is running
  */
const isRunning = async () => {
  return isRegistered
}

/**
  * @function stop
  *
  * @description Function to stop the timeoutJob if running
  *
  * @returns {boolean} Returns true when the job is stopped
  */
const stop = async () => {
  if (isRegistered) {
    await timeoutJob.stop()
    isRegistered = undefined
  }
}

/* istanbul ignore next */
const initLock = async () => {
  if (distLockEnabled) {
    if (!distLock) {
      distLock = createLock(Config.HANDLERS_TIMEOUT.DIST_LOCK, log)
    }
  }
  running = false
}

/* istanbul ignore next */
const acquireLock = async () => {
  if (distLockEnabled) {
    try {
      const acquired = !!(await distLock.acquire(distLockKey, distLockTtl, distLockAcquireTimeout))
      if (acquired) {
        distLock.extensionCount = 0

        // Set up automatic lock extension at one third of the lock TTL
        const extensionInterval = Math.floor(distLockTtl / 3)
        const lockExtender = setInterval(async () => {
          try {
            await distLock.extend(distLockTtl)
            distLock.extensionCount++
            log.debug(`Extended distributed lock for ${distLockTtl}ms (extension #${distLock.extensionCount})`)
          } catch (err) {
            log.error(`Error extending distributed lock (after ${distLock.extensionCount} extensions):`, err)
            clearInterval(lockExtender)
          }
        }, extensionInterval)

        // Store the interval ID so we can clear it when the lock is released
        distLock.extensionTimer = lockExtender
      }
      return acquired
    } catch (err) {
      log.error('Error acquiring distributed lock:', err)
      return false
    }
  }
  log.info('Distributed lock not configured or disabled, proceeding with local lock')
  return running ? false : (running = true)
}

/* istanbul ignore next */
const releaseLock = async () => {
  if (distLockEnabled && distLock) {
    try {
      // Clear the extension timer if it exists
      if (distLock.extensionTimer) {
        clearInterval(distLock.extensionTimer)
        distLock.extensionTimer = null
      }

      await distLock.release()
      log.verbose('Distributed lock released')
    } catch (error) {
      log.error('Error releasing distributed lock:', error)
    }
  }
  running = false
}

const countAndRethrow = (err, params) => {
  if (!Config.INSTRUMENTATION_METRICS_DISABLED) {
    rethrow.rethrowAndCountFspiopError(err, params)
  }
  throw err
}

const initializeMetrics = () => {
  if (!Config.INSTRUMENTATION_METRICS_DISABLED) {
    Metrics.setup(Config.INSTRUMENTATION_METRICS_CONFIG)
    log.info('Metrics setup completed')
  }
}

/**
  * @function RegisterTimeoutHandlers
  *
  * @async
  * @description Registers the timeout handler by starting the timeoutJob cron
  * @returns {Promise<boolean>} - Returns a boolean: true if successful, or throws and error if failed
  */
const registerTimeoutHandler = async () => {
  try {
    initializeMetrics()

    if (isRegistered) {
      await stop()
    }

    await initLock()

    timeoutJob = CronJob.from({
      cronTime: Config.HANDLERS_TIMEOUT_TIMEXP,
      onTick: timeout,
      start: false,
      timeZone: Config.HANDLERS_TIMEOUT_TIMEZONE
    })
    isRegistered = true

    await timeoutJob.start()
    log.info('registerTimeoutHandler is done')
    return true
  } catch (err) {
    log.error('error in registerTimeoutHandler:', err)
    countAndRethrow(err, { operation: 'registerTimeoutHandler' })
  }
}

/**
  * @function RegisterAllHandlers
  *
  * @async
  * @description Registers all handlers in timeouts
  *
  * @returns {boolean} - Returns a boolean: true if successful, or throws and error if failed
  */
const registerAllHandlers = async () => {
  try {
    if (!Config.HANDLERS_TIMEOUT_DISABLED) {
      await registerTimeoutHandler()
    }
    log.info('registerAllHandlers is done')
    return true
  } catch (err) {
    log.error('error in registerAllHandlers:', err)
    countAndRethrow(err, { operation: 'registerAllHandlers' })
  }
}

const createFSPIOPTimeoutError = () => ErrorHandler.Factory.createFSPIOPError(ErrorHandler.Enums.FSPIOPErrorCodes.TRANSFER_EXPIRED).toApiErrorObject(Config.ERROR_HANDLING)

module.exports = {
  timeout,
  registerAllHandlers,
  registerTimeoutHandler,
  isRunning,
  stop // exported for testing purposes only
}
