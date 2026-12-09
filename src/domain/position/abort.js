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

 * Infitx
 - Vijay Kumar Guthi <vijaya.guthi@infitx.com>
 - Kevin Leyow <kevin.leyow@infitx.com>
 - Kalin Krustev <kalin.krustev@infitx.com>
 - Steven Oderayi <steven.oderayi@infitx.com>
 - Eugen Klymniuk <eugen.klymniuk@infitx.com>

 --------------

 ******/
const { Enum } = require('@mojaloop/central-services-shared')
const ErrorHandler = require('@mojaloop/central-services-error-handling')
const Config = require('../../lib/config')
const Utility = require('@mojaloop/central-services-shared').Util
const MLNumber = require('@mojaloop/ml-number')
const Logger = require('../../shared/logger').logger
const StateRules = require('./stateRules')
const { recordSkippedMessage } = require('./skippedMessage')

/**
 * @function processPositionAbortBin
 *
 * @async
 * @description This is the domain function to process a bin of abort / fx-abort messages of a single participant account.
 *
 * @param {array} abortBins - an array containing abort / fx-abort action bins
 * @param {object} options
 *   @param {number} accumulatedPositionValue - value of position accumulated so far from previous bin processing
 *   @param {number} accumulatedPositionReservedValue - value of position reserved accumulated so far, not used but kept for consistency
 *   @param {object} accumulatedTransferStates - object with transfer id keys and transfer state id values. Used to check if transfer is in correct state for processing. Clone and update states for output.
 *   @param {object} transferInfoList - object with transfer id keys and transfer info values. Used to pass transfer info to domain function.
 *   @param {boolean} changePositions - whether to change positions or not
 * @returns {object} - Returns an object containing accumulatedPositionValue, accumulatedPositionReservedValue, accumulatedTransferStateChanges, accumulatedTransferStates, resultMessages, limitAlarms or throws an error if failed
 */
const processPositionAbortBin = async (
  abortBins,
  {
    accumulatedPositionValue,
    accumulatedPositionReservedValue,
    accumulatedTransferStates,
    accumulatedFxTransferStates,
    isFx,
    changePositions = true
  }
) => {
  const transferStateChanges = []
  const participantPositionChanges = []
  const resultMessages = []
  const followupMessages = []
  const fxTransferStateChanges = []
  const accumulatedTransferStatesCopy = Object.assign({}, accumulatedTransferStates)
  const accumulatedFxTransferStatesCopy = Object.assign({}, accumulatedFxTransferStates)
  let runningPosition = new MLNumber(accumulatedPositionValue)

  if (abortBins && abortBins.length > 0) {
    for (const binItem of abortBins) {
      Logger.isDebugEnabled && Logger.debug(`processPositionAbortBin::binItem: ${JSON.stringify(binItem.message.value)}`)
      const cyrilResult = binItem.message.value.content.context?.cyrilResult

      // A regular abort has only transfer steps and no transferStateChanges: what Cyril returns for a
      // transfer with no related fxTransfer. FX aborts, and aborts with FX steps, are chains (below).
      const isRegularAbort = !isFx &&
        cyrilResult?.positionChanges?.length > 0 &&
        cyrilResult.positionChanges.every(positionChange => !positionChange.isFxTransferStateChange) &&
        !(cyrilResult.transferStateChanges?.length > 0)

      if (isRegularAbort) {
        // The reservation is released only from RECEIVED_ERROR. Any other state means this message is a
        // duplicate or arrived after another decision: skip it without changing state or position,
        // sending a notification or throwing.
        // Read the running state, so a copy later in this bin sees what an earlier copy did.
        const transferId = binItem.message.value.content.uriParams.id
        const action = binItem.message.value.metadata.event.action
        const currentState = accumulatedTransferStatesCopy[transferId]
        const outcome = StateRules.classify(action, currentState)
        if (outcome !== StateRules.OUTCOME.APPLY) {
          recordSkippedMessage(binItem, action, transferId, outcome, currentState)
          continue
        }
      } else {
        // An FX abort (the FXP's error) or an FX-linked abort (the payee's error on a transfer with a
        // conversion) is a chain of steps, one per message. Check the chain's starting part: the
        // fxTransfer named in an FX abort, or the transfer. It may already be ABORTED_ERROR, when its own
        // step came first.
        const startingPartId = binItem.message.value.content.uriParams.id
        const action = binItem.message.value.metadata.event.action
        const startingState = isFx ? accumulatedFxTransferStatesCopy[startingPartId] : accumulatedTransferStatesCopy[startingPartId]
        if (!StateRules.isChainStartingState(StateRules.CHAIN.ABORT, startingState)) {
          // The abort has been overtaken by another decision, whose own chain (or the timeout) handles
          // every part: change nothing, send nothing.
          recordSkippedMessage(binItem, action, startingPartId, StateRules.classify(action, startingState), startingState)
          continue
        }
      }

      if (!cyrilResult || !cyrilResult.positionChanges || cyrilResult.positionChanges.length === 0) {
        throw ErrorHandler.Factory.createFSPIOPError(ErrorHandler.Enums.FSPIOPErrorCodes.INTERNAL_SERVER_ERROR)
      }

      // Handle position movements
      // Iterate through positionChanges and handle each position movement, mark as done and publish a position-commit kafka message again for the next item
      // Find out the first item to be processed
      const positionChangeIndex = cyrilResult.positionChanges.findIndex(positionChange => !positionChange.isDone)
      const positionChangeToBeProcessed = cyrilResult.positionChanges[positionChangeIndex]

      let applyStep = true
      if (!isRegularAbort) {
        // Check the part of the step about to be applied: it must still hold its reservation.
        const action = binItem.message.value.metadata.event.action
        const partId = StateRules.stepPartId(positionChangeToBeProcessed)
        const partState = positionChangeToBeProcessed.isFxTransferStateChange
          ? accumulatedFxTransferStatesCopy[partId]
          : accumulatedTransferStatesCopy[partId]
        const stepOutcome = StateRules.classifyStep(StateRules.STEP.RELEASE, partState)
        if (stepOutcome === StateRules.OUTCOME.ALREADY_DONE) {
          if (!StateRules.hasEarlierStepForSamePart(cyrilResult.positionChanges, positionChangeIndex)) {
            // A copy of a step already applied: the original sent the follow-up or the notifications.
            recordSkippedMessage(binItem, action, partId, stepOutcome, partState)
            continue
          }
          // The second step for a part with two reservations: it was released by the first, go on.
          Logger.isErrorEnabled && Logger.error(`processPositionAbortBin::step for an already released part - id: ${binItem.message.value.content.uriParams.id}, part: ${partId}, state: ${partState}`)
          applyStep = false
        } else if (stepOutcome !== StateRules.OUTCOME.APPLY) {
          // A linked part was decided otherwise (or is in an unexpected state). What to do is an open
          // decision (FX design §18, decision 1). Until it is made, keep today's behaviour: apply the step.
          Logger.isErrorEnabled && Logger.error(`processPositionAbortBin::step applied although its part was decided otherwise - id: ${binItem.message.value.content.uriParams.id}, part: ${partId}, state: ${partState}, outcome: ${stepOutcome}`)
        }
      }

      if (applyStep && positionChangeToBeProcessed.isFxTransferStateChange) {
        const { participantPositionChange, fxTransferStateChange, transferStateId, updatedRunningPosition } =
          _handleParticipantPositionChangeFx(runningPosition, positionChangeToBeProcessed.amount, positionChangeToBeProcessed.commitRequestId, accumulatedPositionReservedValue)
        runningPosition = updatedRunningPosition
        participantPositionChanges.push(participantPositionChange)
        fxTransferStateChanges.push(fxTransferStateChange)
        accumulatedFxTransferStatesCopy[positionChangeToBeProcessed.commitRequestId] = transferStateId
        const patchMessages = _constructPatchNotificationResultMessage(
          binItem,
          cyrilResult
        )
        for (const patchMessage of patchMessages) {
          resultMessages.push({ binItem, message: patchMessage })
        }
      } else if (applyStep) {
        const { participantPositionChange, transferStateChange, transferStateId, updatedRunningPosition } =
          _handleParticipantPositionChange(runningPosition, positionChangeToBeProcessed.amount, positionChangeToBeProcessed.transferId, accumulatedPositionReservedValue)
        runningPosition = updatedRunningPosition
        participantPositionChanges.push(participantPositionChange)
        transferStateChanges.push(transferStateChange)
        accumulatedTransferStatesCopy[positionChangeToBeProcessed.transferId] = transferStateId
      }
      binItem.result = { success: true }
      const from = binItem.message.value.from
      cyrilResult.positionChanges[positionChangeIndex].isDone = true
      const nextIndex = cyrilResult.positionChanges.findIndex(positionChange => !positionChange.isDone)
      if (nextIndex === -1) {
        // All position changes are done, we need to inform all the participants about the abort
        // Construct a list of messages excluding the original message as it will notified anyway
        for (const positionChange of cyrilResult.positionChanges) {
          if (positionChange.isFxTransferStateChange) {
            if (positionChange.notifyTo) {
              // Construct/Forward the error message
              const resultMessage = _constructOrForwardAbortResultMessage(binItem, positionChange.commitRequestId, from, positionChange.notifyTo, positionChange.isOriginalId, true)
              resultMessages.push({ binItem, message: Utility.clone(resultMessage) })
            }
          } else {
            // Construct/Forward the error message
            const resultMessage = _constructOrForwardAbortResultMessage(binItem, positionChange.transferId, from, positionChange.notifyTo, positionChange.isOriginalId, false)
            resultMessages.push({ binItem, message: Utility.clone(resultMessage) })
          }
        }
        // Add notifications in the transferStateChanges if available
        if (Array.isArray(cyrilResult.transferStateChanges)) {
          for (const transferStateChange of cyrilResult.transferStateChanges) {
            const resultMessage = _constructOrForwardAbortResultMessage(binItem, transferStateChange.transferId, from, transferStateChange.notifyTo, transferStateChange.isOriginalId, false)
            resultMessages.push({ binItem, message: Utility.clone(resultMessage) })
            delete transferStateChange.isOriginalId
            delete transferStateChange.notifyTo
            transferStateChanges.push({ ...transferStateChange })
            accumulatedTransferStatesCopy[transferStateChange.transferId] = transferStateChange.transferStateId
          }
        }
      } else {
        // There are still position changes to be processed
        // Send position-commit kafka message again for the next item
        const participantCurrencyId = cyrilResult.positionChanges[nextIndex].participantCurrencyId
        // const followupMessage = _constructTransferAbortFollowupMessage(binItem, transferId, payerFsp, payeeFsp, transfer)
        // Pass down the context to the followup message with mutated cyrilResult
        const followupMessage = { ...binItem.message.value }
        // followupMessage.content.context = binItem.message.value.content.context
        followupMessages.push({ binItem, messageKey: participantCurrencyId.toString(), message: followupMessage })
      }
    }
  }

  return {
    accumulatedPositionValue: changePositions ? runningPosition.toNumber() : accumulatedPositionValue,
    accumulatedTransferStates: accumulatedTransferStatesCopy, // finalized transfer state after fulfil processing
    accumulatedPositionReservedValue, // not used but kept for consistency
    accumulatedTransferStateChanges: transferStateChanges, // transfer state changes to be persisted in order
    accumulatedFxTransferStates: accumulatedFxTransferStatesCopy, // finalized fx transfer state after fulfil processing
    accumulatedFxTransferStateChanges: fxTransferStateChanges, // fx transfer state changes to be persisted in order
    accumulatedPositionChanges: changePositions ? participantPositionChanges : [], // participant position changes to be persisted in order
    notifyMessages: resultMessages, // array of objects containing bin item and result message. {binItem, message}
    followupMessages // array of objects containing bin item, message key and followup message. {binItem, messageKey, message}
  }
}

const _constructOrForwardAbortResultMessage = (binItem, id, from, notifyTo, isOriginalId, isFx) => {
  const errorInformation = binItem.decodedPayload?.errorInformation
  let fromCalculated = from
  let fspiopError

  if (binItem.message?.value.metadata.event.action === Enum.Events.Event.Action.FX_ABORT_VALIDATION || binItem.message?.value.metadata.event.action === Enum.Events.Event.Action.ABORT_VALIDATION) {
    fromCalculated = Config.HUB_NAME
    // Keep the description the fulfil handler produced (e.g. "... - Invalid FX fulfilment")
    fspiopError = errorInformation
      ? ErrorHandler.Factory.createFSPIOPErrorFromErrorInformation(errorInformation, null, null).toApiErrorObject(Config.ERROR_HANDLING)
      : ErrorHandler.Factory.createFSPIOPError(ErrorHandler.Enums.FSPIOPErrorCodes.VALIDATION_ERROR, null, null, null, null).toApiErrorObject(Config.ERROR_HANDLING)
  } else {
    fspiopError = ErrorHandler.Factory.createFSPIOPErrorFromErrorInformation(errorInformation, null, null).toApiErrorObject(Config.ERROR_HANDLING)
  }

  if (!isOriginalId) {
    fromCalculated = Config.HUB_NAME
  }

  const state = Utility.StreamingProtocol.createEventState(
    Enum.Events.EventStatus.FAILURE.status,
    fspiopError.errorInformation.errorCode,
    fspiopError.errorInformation.errorDescription
  )
  // Create metadata for the message
  const metadata = Utility.StreamingProtocol.createMetadataWithCorrelatedEvent(
    id,
    Enum.Kafka.Topics.POSITION,
    (isFx && !isOriginalId) ? Enum.Events.Event.Action.FX_ABORT : binItem.message?.value.metadata.event.action, // This will be replaced anyway in Kafka.produceGeneralMessage function
    state
  )
  const resultMessage = Utility.StreamingProtocol.createMessage(
    id,
    notifyTo,
    fromCalculated,
    metadata,
    binItem.message.value.content.headers, // Headers don't really matter here. ml-api-adapter will ignore them and create their own.
    fspiopError,
    { id },
    'application/json',
    binItem.message.value.content.context
  )
  if (!resultMessage.content.context) {
    resultMessage.content.context = {}
  }
  resultMessage.content.context.isOriginalId = isOriginalId

  return resultMessage
}

const _constructPatchNotificationResultMessage = (binItem, cyrilResult) => {
  const messages = []
  const patchNotifications = cyrilResult.patchNotifications
  if (!patchNotifications || patchNotifications.length === 0) {
    return messages
  }
  for (const patchNotification of patchNotifications) {
    const commitRequestId = patchNotification.commitRequestId
    const fxpName = patchNotification.fxpName
    // const fulfilment = patchNotification.fulfilment
    // const completedTimestamp = patchNotification.completedTimestamp
    const headers = {
      ...binItem.message.value.content.headers,
      'fspiop-source': Config.HUB_NAME,
      'fspiop-destination': fxpName
    }

    const fulfil = {
      conversionState: Enum.Transfers.TransferState.ABORTED
      // fulfilment,
      // completedTimestamp
    }

    const state = Utility.StreamingProtocol.createEventState(
      Enum.Events.EventStatus.SUCCESS.status,
      null,
      null
    )
    const metadata = Utility.StreamingProtocol.createMetadataWithCorrelatedEvent(
      commitRequestId,
      Enum.Kafka.Topics.TRANSFER,
      Enum.Events.Event.Action.FX_NOTIFY,
      state
    )

    const resultMessage = Utility.StreamingProtocol.createMessage(
      commitRequestId,
      fxpName,
      Config.HUB_NAME,
      metadata,
      headers,
      fulfil,
      { id: commitRequestId },
      'application/json',
      binItem.message.value.content.context
    )

    messages.push(resultMessage)
  }
  return messages
}

const _handleParticipantPositionChange = (runningPosition, transferAmount, transferId, accumulatedPositionReservedValue) => {
  const transferStateId = Enum.Transfers.TransferInternalState.ABORTED_ERROR
  const updatedRunningPosition = new MLNumber(runningPosition.add(transferAmount).toFixed(Config.AMOUNT.SCALE))

  const participantPositionChange = {
    transferId, // Need to delete this in bin processor while updating transferStateChangeId
    transferStateChangeId: null, // Need to update this in bin processor while executing queries
    value: updatedRunningPosition.toNumber(),
    change: transferAmount,
    reservedValue: accumulatedPositionReservedValue
  }

  // Construct transfer state change object
  const transferStateChange = {
    transferId,
    transferStateId,
    reason: null
  }
  return { participantPositionChange, transferStateChange, transferStateId, updatedRunningPosition }
}

const _handleParticipantPositionChangeFx = (runningPosition, transferAmount, commitRequestId, accumulatedPositionReservedValue) => {
  const transferStateId = Enum.Transfers.TransferInternalState.ABORTED_ERROR
  // Amounts in `transferParticipant` for the payee are stored as negative values
  const updatedRunningPosition = new MLNumber(runningPosition.add(transferAmount).toFixed(Config.AMOUNT.SCALE))

  const participantPositionChange = {
    commitRequestId, // Need to delete this in bin processor while updating fxTransferStateChangeId
    fxTransferStateChangeId: null, // Need to update this in bin processor while executing queries
    value: updatedRunningPosition.toNumber(),
    change: transferAmount,
    reservedValue: accumulatedPositionReservedValue
  }

  const fxTransferStateChange = {
    commitRequestId,
    transferStateId,
    reason: null
  }
  return { participantPositionChange, fxTransferStateChange, transferStateId, updatedRunningPosition }
}

module.exports = {
  processPositionAbortBin
}
