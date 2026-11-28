/*****
 License
 --------------
 Copyright © 2020-2026 Mojaloop Foundation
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

 * TigerBeetle
 - Lewis Daly <lewis@tigerbeetle.com>
 --------------
 ******/

import assert from 'node:assert'
import {
  AccountFilterFlags,
  AccountFlags,
  amount_max,
  Client,
  CreateAccountStatus,
  CreateTransferStatus,
  id,
  QueryFilterFlags,
  Transfer,
  TransferFlags
} from 'tigerbeetle-node'
import {
  FulfilHandlerInput,
  PaymentFulfilResult,
} from '../../../handlers/payment-fulfil'
import {
  PaymentPrepareResult,
  PrepareHandlerInput
} from '../../../handlers/payment-prepare'
import { ApplicationConfig } from '../../../lib/config'
import { assertBoolean, convertBigIntToNumber } from '../../../lib/config/util'
import { logger } from '../../../shared/logger'
import * as Result from '../shared/results'
import {
  AccountCode,
  AnyQuery,
  CommandResult,
  CreateDfspCommand,
  CreateDfspResponse,
  CreateHubAccountCommand,
  CreateHubAccountResponse,
  DeactivateDfspResponse,
  DepositCommand,
  DepositResponse,
  DfspAccountResponse,
  Enums,
  GetAllDfspAccountsQuery,
  GetAllDfspsResponse,
  GetDfspAccountsQuery,
  GetNetDebitCapQuery,
  GetNetDebitCapsQuery,
  GetSettlementQuery,
  GetSettlementsQuery,
  GetSettlementsQueryResponse,
  GetSettlementWindowQuery,
  GetSettlementWindowsQuery,
  GetSettlementWindowsQueryResponse,
  HubAccountResponse,
  Ledger,
  LedgerAccount,
  LegacyLedgerAccount,
  LegacyLedgerAccountNoValue,
  LegacyLedgerDfsp,
  LegacyLimit,
  LegacyLimitItem,
  LegacySettlementState,
  LookupTransferQuery,
  LookupTransferQueryResponse,
  LookupTransferResultType,
  Payment,
  PaymentFulfilled,
  QueryResult,
  QueryResultWithNotFound,
  SetNetDebitCapCommand,
  Settlement,
  SettlementAbortCommand,
  SettlementCloseWindowCommand,
  SettlementCommitCommand,
  SettlementParticipantV2,
  SettlementPrepareCommand,
  SettlementUpdateCommand,
  SettlementUpdateV2,
  SettlementWindow,
  SettlementWindowState,
  SettlementWindowV2,
  TransferCode,
  WithdrawAbortCommand,
  WithdrawAbortResponse,
  WithdrawCommitCommand,
  WithdrawCommitResponse,
  WithdrawPrepareCommand,
  WithdrawPrepareResponse
} from '../shared/types'
import SettlementDomain from '../../settlement';
import { CloseDfspMasterAccountFailureType, DepositFailureType, DisableDfspAccountFailureType, EnableDfspAccountFailureType, FulfilFailureType, FulfilInternalStatus, default as Helper, default as LedgerTigerBeetleHelper, PrepareInternalStatus, SetNetDebitCapFailureType, TransferFailureResult, WithdrawAbortFailureType, WithdrawCommitFailureType } from './helper'
import { CmdHubCurrencyEnable, ContextPayments, CurrencyConfig, DfspCurrency, DfspRoot, FulfilMeta, FulfilMetaUpdate, GetPaymentMetaResult, InternalDfspCurrency, InternalDfspRoot, NetDebitCap, ParticipantLocation, PaymentMeta, PrepareMeta, QuerySettlementsQuery, SettlementContext, SettlementLegMeta, SettlementLegMetaCreate, SettlementWindowMetaClosed, SettlementWindowMetaState } from './meta-store'
import MetaStore from './meta-store';
import { PaymentTimeout, TimeoutResult } from '../../../handlers/timeout-v2';
import SettlementCalculator from './settlement-calculator';

const ErrorHandler = require('@mojaloop/central-services-error-handling')

interface Dependencies {
  config: ApplicationConfig
  client: Client,
  helper: Helper,
  enums: Enums,
  metaStore: MetaStore,
}

export class LedgerTigerBeetle implements Ledger {
  private readonly config: ApplicationConfig
  private readonly client: Client
  private readonly helper: Helper
  private metaStore: MetaStore

  constructor(private deps: Dependencies) {
    this.config = deps.config
    this.client = deps.client
    this.helper = deps.helper
    this.metaStore = deps.metaStore
  }

  /**
   * In the TigerBeetle Representation of the Ledger, there are no 'Hub' Accounts, since the Hub is
   * implied. Previous handled the Hub as another participant. We _do_ however need to keep track of
   * the settlement models that have been created, and the currencies enabled by the switch.
   */
  public async createHubAccount(cmd: CreateHubAccountCommand): Promise<CreateHubAccountResponse> {
    assert(cmd.currency)
    assert(cmd.settlementModel)
    assert(cmd.settlementModel.name)
    assert(cmd.settlementModel.settlementGranularity)
    assert(cmd.settlementModel.settlementInterchange)
    assert(cmd.settlementModel.settlementDelay)
    assert.equal(cmd.settlementModel.currency, cmd.currency)
    assert(
      cmd.settlementModel.requireLiquidityCheck === true,
      'createHubAccount - currently only allows settlements with liquidity checks enabled'
    )
    assert(cmd.settlementModel.ledgerAccountType)
    assert(cmd.settlementModel.settlementAccountType)
    assertBoolean(cmd.settlementModel.autoPositionReset)

    if (!cmd.ids) {
      cmd.ids = [
        Number(this.deps.helper.idSmall()),
        Number(this.deps.helper.idSmall()),
      ]
    }

    try {
      // Validate the currency is valid.
      await this.metaStore.validateCurrency(cmd.currency)

      const cmdEnableHubCurrency: CmdHubCurrencyEnable = {
        currency: cmd.currency,
        accountTypes: cmd.accountType ? [
          cmd.accountType
        ] : [],
        accountIds: cmd.ids
      }
      const enableHubCurrencyResponse = await this.metaStore.enableHubCurrency(cmdEnableHubCurrency)

      if (enableHubCurrencyResponse.type === 'FAILURE') {
        throw enableHubCurrencyResponse.error
      }

      if (enableHubCurrencyResponse.type === 'EXISTS') {
        return {
          type: 'ALREADY_EXISTS_HUB_ACCOUNT'
        }
      }

      await SettlementDomain.createSettlementModel(cmd.settlementModel)
      return Result.emptyCommandResultSuccess()
    } catch (error: any) {
      if (error.message === 'Settlement Model already exists') {
        return {
          type: 'ALREADY_EXISTS_SETTLEMENT_MODEL'
        }
      }

      return Helper.failure(error)
    }
  }

  /**
   * @method createDfsp
   * @description Create the accounts for the (Dfsp, Currency). If the Dfsp hasn't been created
   * before, it sets up the DfspRoot and DfspCurrency.
   */
  public async createDfsp(cmd: CreateDfspCommand): Promise<CreateDfspResponse> {
    assert(cmd.dfspId)
    assert(cmd.currencies)
    assert(cmd.currencies.length > 0)
    assert.equal(cmd.currencies.length, 1, 'Currently only 1 currency is supported')
    const currency = cmd.currencies[0]
    assertBoolean(cmd.isProxy)

    if (!cmd.ids) {
      const idsToCreate = cmd.currencies.length * 14
      cmd.ids = Array.from({ length: idsToCreate }, (_) => Number(this.deps.helper.idSmall()))
    }
    try {
      await this.metaStore.assertCurrenciesEnabled(cmd.currencies)
      await this.metaStore.assertHubAccountsCreatedForCurrencies(cmd.currencies)

      // Get or create the dfspRoot.
      await this.metaStore.getOrCreateDfspRoot(cmd.dfspId, cmd.isProxy, this.deps.helper.idSmall())
      const resultDfspCurrency = await this.metaStore.getDfspCurrency(cmd.dfspId, currency)

      if (resultDfspCurrency.type === 'FAILURE') {
        return resultDfspCurrency
      }

      // Lookup accounts in TigerBeetle, ensure they exist.
      if (resultDfspCurrency.type === 'SUCCESS') {
        const dfspCurrency = resultDfspCurrency.result
        const accounts = await this.deps.client.lookupAccounts([
          dfspCurrency.deposit,
          dfspCurrency.unrestricted,
          dfspCurrency.unrestrictedLock,
          dfspCurrency.restricted,
          dfspCurrency.reserved,
          dfspCurrency.commitedOutgoing,
        ])
        // TODO: it's probably safe to create them now.
        if (accounts.length !== 6) {
          throw new Error(`Found existing dfsp: ${cmd.dfspId} for currency: ${currency}. `
            + `But found only ${accounts.length} in TigerBeetle.`)
        }

        // Already exists.
        return {
          type: 'ALREADY_EXISTS'
        }
      }

      return this.createDfspAccounts(cmd.dfspId, currency, cmd.ids)
    } catch (err: any) {
      logger.error(`createDfsp() failed with error: ${err.message}`)
      return {
        type: 'FAILURE',
        error: err
      }
    }
  }

  private async createDfspAccounts(id: string, currency: string, ids: Array<number>): Promise<CreateDfspResponse> {
    try {
      // First we create the DfspCurrency.
      const dfspCurrency = await this.metaStore.createDfspCurrency(id, currency, new Date(), ids)
      const dfspRoot = await this.metaStore.getDfspRoot(id)
      const currencyConfig = await this.metaStore.getCurrencyConfig(currency)

      const accounts = this.helper.buildAccountsDfsp(dfspCurrency, currencyConfig, dfspRoot.id)
      const createAccountResults = await this.client.createAccounts(accounts)
      this.helper.mapCreateAccountResults(createAccountResults, accounts)
      return Helper.successEmpty()
    } catch (error: any) {
      return Helper.failure(error)
    }
  }

  public async disableDfsp(cmd: { dfspId: string; }): Promise<CommandResult<void>> {
    assert(cmd)
    assert(cmd.dfspId)

    try {
      const dfspRoot = await this.metaStore.getDfspRoot(cmd.dfspId)
      let closeAccountResult = await this.closeDfspMasterAccount(dfspRoot.id)

      if (closeAccountResult.type === 'CREATE_ACCOUNT') {
        await this.createAccountDevNull()
        closeAccountResult = await this.closeDfspMasterAccount(dfspRoot.id)

        if (closeAccountResult.type === 'CREATE_ACCOUNT') {
          throw new Error(`Failed to closeDfspMasterAccount again with no DevNull account!`)
        }
      }

      if (closeAccountResult.type === 'FAILURE') {
        return Helper.failure(closeAccountResult.error)
      }

      return Helper.successEmpty()
    } catch (error: any) {
      return Helper.failure(error)
    }
  }

  private async closeDfspMasterAccount(masterAccountId: bigint): Promise<DeactivateDfspResponse> {
    // Create a closing transfer to mark this Dfsp as deactivated.
    const closingTransfer: Transfer = {
      ...Helper.createTransferTemplate,
      id: id(),
      debit_account_id: Helper.accountIds.devNull,
      credit_account_id: masterAccountId,
      amount: 0n,
      ledger: Helper.ledgerIds.globalControl,
      code: 100,
      flags: TransferFlags.closing_credit | TransferFlags.pending,
    }
    const transferResults = await this.deps.client.createTransfers([closingTransfer])
    const fatalErrors: Array<TransferFailureResult<CloseDfspMasterAccountFailureType>> = []
    transferResults.forEach((result, idx) => {
      if (idx === 0) {
        switch (result.status) {
          case CreateTransferStatus.created: return
          case CreateTransferStatus.debit_account_not_found:
            // In this case, the devNull account hasn't been created yet.
            fatalErrors.push({ type: 'DEBIT_ACCOUNT_NOT_FOUND', ...result })
            return
          case CreateTransferStatus.credit_account_already_closed:
            fatalErrors.push({ type: 'ALREADY_CLOSED', ...result })
            return
          default:
            fatalErrors.push({ type: 'UNKNOWN', ...result })
            return
        }
      }

      const status = CreateTransferStatus[result.status]
      throw new Error(`Unhandled createTransfers result at ${idx}, ${status}`)
    })

    if (fatalErrors.length === 0) {
      return Helper.successEmpty()
    }

    const firstError = fatalErrors[0]
    switch (firstError.type) {
      case 'DEBIT_ACCOUNT_NOT_FOUND':
        return {
          type: 'CREATE_ACCOUNT'
        }
      case 'ALREADY_CLOSED':
        return {
          type: 'ALREADY_CLOSED'
        }
      case 'UNKNOWN':
        const status = CreateTransferStatus[firstError.status]
        const error = new Error(`closeDfspMasterAccount failed with unexpected error: ${status}.`)
        return Helper.failure(error)
    }
  }

  private async createAccountDevNull(): Promise<void> {
    const accounts = this.helper.buildAccountDevNull()
    const result = await this.deps.client.createAccounts(accounts)
    const fatalErrors = result.map((result, idx) => {
      if (result.status === CreateAccountStatus.exists) return
      if (result.status === CreateAccountStatus.created) return

      const statusStr = CreateAccountStatus[result.status]
      return `createAccounts at idx: ${idx} failed with error: ${statusStr}.`
    }).filter(status => status !== undefined)

    if (fatalErrors.length > 0) {
      throw new Error(`createAccountDevNull - failed to create counterparty account with error: ` +
        `[${fatalErrors.join(', ')}]`)
    }
  }

  public async enableDfsp(cmd: { dfspId: string }): Promise<CommandResult<void>> {
    assert(cmd)
    assert(cmd.dfspId)

    try {
      const dfspRoot = await this.metaStore.getDfspRoot(cmd.dfspId)
      const transfers = await this.deps.client.getAccountTransfers({
        account_id: dfspRoot.id,
        user_data_128: 0n,
        user_data_64: 0n,
        user_data_32: 0,
        code: 0,
        timestamp_min: 0n,
        timestamp_max: 0n,
        limit: 10,
        flags: AccountFilterFlags.credits |
          AccountFilterFlags.reversed,
      })

      if (transfers.length === 0) {
        // Account isn't closed, return success.
        return Helper.successEmpty()
      }

      // Get the the closing transfer and void it.
      const lastClosingTransferId = transfers[0].id
      const createTransferResults = await this.deps.client.createTransfers([{
        ...LedgerTigerBeetleHelper.createTransferTemplate,
        id: id(),
        debit_account_id: 0n,
        credit_account_id: 0n,
        pending_id: lastClosingTransferId,
        amount: 0n,
        ledger: LedgerTigerBeetleHelper.ledgerIds.globalControl,
        code: 0,
        flags: TransferFlags.void_pending_transfer
      }])

      assert.equal(createTransferResults.length, 1, 'expected just 1 transferError result')
      const result = createTransferResults[0]
      switch (result.status) {
        case CreateTransferStatus.created:
        // Pending closing transfer has already been voided, so the account must be open!
        case CreateTransferStatus.pending_transfer_not_pending:
        case CreateTransferStatus.pending_transfer_already_voided:
          return Helper.successEmpty()
        default:
          const statusStr = CreateTransferStatus[result.status]
          const error = new Error(`enableDfsp failed to void transfer with error: ${statusStr}}`)
          return Helper.failure(error)
      }
    } catch (error: any) {
      return Helper.failure(error)
    }
  }

  public async enableDfspAccount(cmd: { dfspId: string; accountId: number; }): Promise<CommandResult<void>> {
    assert(cmd)
    assert(cmd.dfspId)
    assert(typeof cmd.accountId === 'number')
    const accountId = BigInt(cmd.accountId)

    try {
      // Only the Deposit and Unrestricted Accounts can be enabled/disabled.
      const dfspCurrencies = await this.metaStore.getDfspCurrencies(cmd.dfspId)
      if (dfspCurrencies.length === 0) {
        const error = new Error(`enableDfspAccount() - dfsp: ${cmd.dfspId} not found.`)
        return Helper.failure(error)
      }

      const { currency, code } = await this.metaStore.lookupDfspCurrencyByAccountId(cmd.dfspId, accountId)
      switch (code) {
        case AccountCode.Unrestricted:
          break;
        default:
          const error = new Error(`enableDfspAccount() - account id not found, or is not Unrestricted.`)
          return Helper.failure(error)
      }

      const currencyConfig = await this.metaStore.getCurrencyConfig(currency.currency)
      // Look up the closing transfer to void it.
      const closingTransfers = (await this.deps.client.getAccountTransfers({
        account_id: accountId,
        user_data_128: 0n,
        user_data_64: 0n,
        user_data_32: 0,
        code: TransferCode.Close_Account,
        timestamp_min: 0n,
        timestamp_max: 0n,
        limit: 10,
        flags: AccountFilterFlags.credits |
          AccountFilterFlags.reversed,
      })).filter(transfer => transfer.flags & TransferFlags.closing_credit)

      if (closingTransfers.length === 0) {
        // No transfers found, therefore this account must not be closed.
        // Treat is as successful.
        return Helper.successEmpty()
      }
      const lastClosingTransfer = closingTransfers[0]
      // Void the closing transfer to reopen this account.
      const voidClosingTransfer: Transfer = {
        ...LedgerTigerBeetleHelper.createTransferTemplate,
        id: id(),
        pending_id: lastClosingTransfer.id,
        debit_account_id: currency.unrestrictedLock,
        credit_account_id: currency.unrestricted,
        amount: 0n,
        ledger: currencyConfig.idOperation,
        code: TransferCode.Close_Account,
        flags: TransferFlags.void_pending_transfer
      }
      const transferResults = await this.deps.client.createTransfers([voidClosingTransfer])
      const fatalErrors: Array<TransferFailureResult<EnableDfspAccountFailureType>> = []

      transferResults.forEach((result, idx) => {
        if (idx === 0) {
          switch (result.status) {
            case CreateTransferStatus.created:
            case CreateTransferStatus.pending_transfer_already_voided:
              return
            default:
              fatalErrors.push({ type: 'UNKNOWN', ...result })
              return
          }
        }

        throw new Error(`Unhandled transfer error: ${idx}, ${CreateTransferStatus[result.status]}.`)
      })

      return Helper.successEmpty()
    } catch (error: any) {
      return Helper.failure(error)
    }
  }

  public async disableDfspAccount(cmd: { dfspId: string; accountId: number; }): Promise<CommandResult<void>> {
    assert(cmd)
    assert(cmd.dfspId)
    assert(typeof cmd.accountId === 'number')
    const accountId = BigInt(cmd.accountId)

    try {
      // Only the Deposit and Unrestricted Accounts can be enabled/disabled.
      const dfspCurrencies = await this.metaStore.getDfspCurrencies(cmd.dfspId)
      if (dfspCurrencies.length === 0) {
        return {
          type: 'FAILURE',
          error: new Error(`enableDfspAccount() - dfsp: ${cmd.dfspId} not found.`)
        }
      }

      const {
        currency,
        code
      } = await this.metaStore.lookupDfspCurrencyByAccountId(cmd.dfspId, accountId)
      switch (code) {
        case AccountCode.Unrestricted:
          break;
        default:
          const error = new Error(`disableDfspAccount - Can only update Unrestricted account.`)
          return Helper.failure(error)
      }

      const currencyConfig = await this.metaStore.getCurrencyConfig(currency.currency)

      // Create a closing transfer to mark this Account as deactivated
      const closingTransfer: Transfer = {
        ...LedgerTigerBeetleHelper.createTransferTemplate,
        id: id(),
        debit_account_id: currency.unrestrictedLock,
        credit_account_id: currency.unrestricted,
        amount: 0n,
        ledger: currencyConfig.idOperation,
        code: TransferCode.Close_Account,
        flags: TransferFlags.closing_credit | TransferFlags.pending,
      }
      const transferResults = await this.deps.client.createTransfers([closingTransfer])
      const fatalErrors: Array<TransferFailureResult<DisableDfspAccountFailureType>> = []

      transferResults.forEach((result, idx) => {
        if (idx === 0) {
          switch (result.status) {
            case CreateTransferStatus.created:
            case CreateTransferStatus.credit_account_already_closed:
              return
            default:
              fatalErrors.push({ type: 'UNKNOWN', ...result })
              return
          }
        }

        throw new Error(`unhandled transfer error: ${idx}, ${CreateTransferStatus[result.status]}`)
      })

      return {
        type: 'SUCCESS'
      }

    } catch (err: any) {
      return {
        type: 'FAILURE',
        error: err
      }
    }
  }

  /**
   * Get a list of all the CurrencyConfigs registered on the Ledger.
   */
  public async getCurrencyConfigs(): Promise<Array<CurrencyConfig>> {
    const currencyConfigs = await this.metaStore.getCurrencyConfigsMap()
    return Object.values(currencyConfigs)
  }

  /**
   * Look up the net debit cap for the dfsp + currency based on the last credit transfer to the 
   * net debit cap control account.
   */
  private async getInternalNetDebitCap(dfspId: string, currency: string):
    Promise<QueryResultWithNotFound<NetDebitCap>> {
    const dfspCurrencyResult = await this.metaStore.getDfspCurrency(dfspId, currency)
    if (dfspCurrencyResult.type !== 'SUCCESS') {
      return dfspCurrencyResult
    }

    const dfspCurrency = dfspCurrencyResult.result

    // Lookup the last transfer to the net debit cap account.
    const transfers = await this.deps.client.getAccountTransfers({
      account_id: dfspCurrency.netDebitCap,
      user_data_128: 0n,
      user_data_64: 0n,
      user_data_32: 0,
      code: TransferCode.Set_Net_Debit_Cap,
      timestamp_min: 0n,
      timestamp_max: 0n,
      limit: 10,
      flags: AccountFilterFlags.credits |
        AccountFilterFlags.reversed,
    })

    if (transfers.length === 0) {
      // throw new Error(`No net debit cap found for dfspId: ${dfspId}, ${currency}.`)
      // If no Net Debit Cap is explicitly set, we assume it is unlimited.
      return {
        type: 'SUCCESS',
        result: {
          type: 'UNLIMITED',
          dfspId,
          currency,
        }
      }
    }


    const last = transfers[0]
    // 1 = LIMITED,  0 = UNLIMITED.
    if (last.user_data_32 === 0) {
      return {
        type: 'SUCCESS',
        result: {
          type: 'UNLIMITED',
          dfspId,
          currency,
        }
      }
    }
    assert(last.user_data_32 === 1, 'Expected last.user_data_32 to be either 1 or 0.')
    const alarmPercentage = convertBigIntToNumber(last.user_data_64)
    const amount = last.amount
    return {
      type: 'SUCCESS',
      result: {
        type: 'LIMITED',
        dfspId,
        currency,
        alarmPercentage,
        amount
      }
    }
  }

  private hydrateNetDebitCap(dfspCurrency: DfspCurrency, transfer: Transfer): NetDebitCap {
    if (transfer.user_data_32 === 0) {
      return {
        type: 'UNLIMITED',
        dfspId: dfspCurrency.dfspId,
        currency: dfspCurrency.currency,
      }
    }

    assert(transfer.user_data_32 === 1, 'Expected last.user_data_32 to be either 1 or 0.')
    const alarmPercentage = convertBigIntToNumber(transfer.user_data_64)
    const amount = transfer.amount
    return {
      type: 'LIMITED',
      dfspId: dfspCurrency.dfspId,
      currency: dfspCurrency.currency,
      alarmPercentage,
      amount,
    }
  }

  /**
   * Returns a map of 'dfspId:currency' => NetDebitCap.
   */
  private async getInternalNetDebitCaps(): Promise<Record<string, NetDebitCap>> {
    // Breadth first - query for all Set_Net_Debit_Cap Transfers. 
    const transfers = await this.client.queryTransfers({
      user_data_128: 0n,
      user_data_64: 0n,
      user_data_32: 0,
      ledger: 0,
      code: TransferCode.Set_Net_Debit_Cap,
      timestamp_min: 0n,
      timestamp_max: 0n,
      limit: 8000,
      flags: QueryFilterFlags.reversed
    })

    if (transfers.length === 8000) {
      throw new Error(`Not Implemented: Could not find all NetDebitCap transfers.` +
        `We now need to go through each dfsp+currency.`)
    }

    const netDebitCapAccountIdSet: Set<bigint> = new Set()
    const lastTransferMap: Record<string, Transfer> = {}
    transfers.forEach(transfer => {
      if (!netDebitCapAccountIdSet.has(transfer.credit_account_id)) {
        lastTransferMap[transfer.credit_account_id.toString()] = transfer
        netDebitCapAccountIdSet.add(transfer.credit_account_id)
      }
    })

    // Get unique accountIds.
    const netDebitCapAccountIds = [...netDebitCapAccountIdSet]
    // Now lookup the DfspCurrency for these account ids.
    const dfspCurrencies = await this.metaStore.dfspCurrenciesForNetDebitCapAccountIds(netDebitCapAccountIds)

    const results: Record<string, NetDebitCap> = {}
    Object.entries(dfspCurrencies).forEach(([id, dfspCurrency]) => {
      const lastTransfer = lastTransferMap[id]
      assert(lastTransfer, `No lastTransfer found for id: ${id}.`)

      const dfspCurrencyKey = `${dfspCurrency.dfspId}:${dfspCurrency.currency}`
      results[dfspCurrencyKey] = this.hydrateNetDebitCap(dfspCurrency, lastTransfer)
    })

    return results
  }

  public async deposit(cmd: DepositCommand): Promise<DepositResponse> {
    assert(cmd.amount)
    assert(cmd.currency)
    assert(cmd.dfspId)
    assert(cmd.transferId)
    assert(cmd.reason)

    try {
      // Backwards compatibility - first check if the Dfsp exists.
      try {
        await this.metaStore.getDfspRoot(cmd.dfspId)
      } catch (err) {
        return {
          type: 'NOT_FOUND'
        }
      }

      // Lookup the net debit cap.
      const netDebitCapResult = await this.getInternalNetDebitCap(cmd.dfspId, cmd.currency)
      if (netDebitCapResult.type === 'NOT_FOUND') {
        return { type: 'NOT_FOUND' }
      }
      if (netDebitCapResult.type === 'FAILURE') {
        return Helper.failure(netDebitCapResult.error)
      }
      const netDebitCap = netDebitCapResult.result
      const dfspCurrencyResult = await this.metaStore.getDfspCurrency(cmd.dfspId, cmd.currency)
      if (dfspCurrencyResult.type === 'NOT_FOUND') {
        return {
          type: 'NOT_FOUND'
        }
      }
      if (dfspCurrencyResult.type === 'FAILURE') {
        throw dfspCurrencyResult.error
      }
      const dfspCurrency = dfspCurrencyResult.result
      const currency = await this.metaStore.getCurrencyConfig(cmd.currency)

      let netDebitCapLockAmount = amount_max
      if (netDebitCap.type === 'LIMITED') {
        netDebitCapLockAmount = netDebitCap.amount
      }
      const transfers = this.helper.buildTransfersDeposit(
        cmd.transferId, cmd.amount, netDebitCap, dfspCurrency, currency
      )

      const createTransfersResults = await this.deps.client.createTransfers(transfers)
      const fatalErrors: Array<TransferFailureResult<DepositFailureType>> = []

      createTransfersResults.forEach((result, idx) => {
        // Ignore noisy errors
        if (result.status === CreateTransferStatus.linked_event_failed) return
        if (result.status === CreateTransferStatus.created) return

        if (idx === 0) {
          switch (result.status) {
            case CreateTransferStatus.exists:
              fatalErrors.push({ type: 'EXISTS', ...result })
              return
            case CreateTransferStatus.credit_account_already_closed:
              fatalErrors.push({ type: 'CLOSED', ...result })
              return
            case CreateTransferStatus.exists_with_different_flags:
            case CreateTransferStatus.exists_with_different_pending_id:
            case CreateTransferStatus.exists_with_different_timeout:
            case CreateTransferStatus.exists_with_different_debit_account_id:
            case CreateTransferStatus.exists_with_different_credit_account_id:
            case CreateTransferStatus.exists_with_different_amount:
            case CreateTransferStatus.exists_with_different_user_data_128:
            case CreateTransferStatus.exists_with_different_user_data_64:
            case CreateTransferStatus.exists_with_different_user_data_32:
            case CreateTransferStatus.exists_with_different_ledger:
            case CreateTransferStatus.exists_with_different_code:
              fatalErrors.push({ type: 'MODIFIED', ...result })
              return
          }
        }

        throw new Error(`unhandled transfer error: ${idx}, ${CreateTransferStatus[result.status]}`)
      })

      if (fatalErrors.length > 0) {
        const firstError = fatalErrors[0]
        let error
        switch (firstError.type) {
          case 'EXISTS':
            return {
              type: 'ALREADY_EXISTS'
            }
          case 'MODIFIED':
            error = new Error(`deposit failed - transfer already exists with different parameters`)
            break
          case 'CLOSED':
            error = new Error(`deposit failed - the dfsp account is closed.`)
            break
          case 'UNKNOWN':
            const statusStr = CreateTransferStatus[firstError.status]
            error = new Error(`deposit failed with error: ${statusStr}`)
            break
        }
        return Helper.failure(error)
      }

      // Backwards compatibility: Keep track of last deposit time in MetaStore.
      await this.metaStore.updateChangedDateSettlement(cmd.dfspId, cmd.currency, new Date())
      return Helper.successEmpty()
    } catch (error: any) {
      return Helper.failure(error)
    }
  }

  public async withdrawPrepare(cmd: WithdrawPrepareCommand): Promise<WithdrawPrepareResponse> {
    assert(cmd.transferId)
    assert(cmd.currency)
    assert(cmd.dfspId)
    assert(typeof cmd.amount === 'number')
    assert(cmd.reason)
    try {
      const dfspContext = await this.metaStore.getContextDfsps([cmd.currency], [cmd.dfspId])
      if (dfspContext.dfspCurrencies.length === 0) {
        return Helper.failure(new Error(`No dfspCurrency for: ${cmd.dfspId}, ${cmd.currency}.`))
      }
      const dfspCurrency = dfspContext.dfspCurrencies[0]
      if (dfspContext.dfspRoots.length === 0) {
        return Helper.failure(new Error(`No dfspRoots found for dfsp: ${cmd.dfspId}.`))
      }
      const dfspRoot = dfspContext.dfspRoots[0]
      if (dfspContext.currencyConfigs.length === 0) {
        return Helper.failure(new Error(`No currencyConfig found for currency: ${cmd.currency}.`))
      }
      const currency = dfspContext.currencyConfigs[0]

      const netDebitCapResult = await this.getInternalNetDebitCap(cmd.dfspId, cmd.currency)

      if (netDebitCapResult.type !== 'SUCCESS') {
        return Helper.failure(netDebitCapResult.error)
      }
      const netDebitCap = netDebitCapResult.result

      const transfers = this.helper.buildTransfersWithdrawPrepare(
        cmd.transferId, cmd.amount, netDebitCap, dfspCurrency, dfspRoot, currency
      )

      const createTransfersResults = await this.deps.client.createTransfers(transfers)
      const fatalErrors = this.helper.mapWithdrawPrepareToPrepareResult(
        createTransfersResults, netDebitCap
      )

      if (fatalErrors.length > 0) {
        const firstError = fatalErrors[0]
        switch (firstError.type) {
          case 'INSUFFICIENT_FUNDS':
            // Backwards compatibility - always update the changed date for the settlement account?
            await this.metaStore.updateChangedDateSettlement(cmd.dfspId, cmd.currency, new Date())
            // In the future, we should return this error.
            // return Helper.failure(new Error(`withdrawPrepare() failed - insufficent funds.`))
            return { type: 'INSUFFICIENT_FUNDS' }
          case 'ACCOUNT_CLOSED':
            // In the future, we should return this error.
            return Helper.failure(new Error(`withdrawPrepare() failed - account closed.`))
          case 'TRANSFER_ID_REUSED':
            return Helper.failure(new Error(`withdrawPrepare() failed - transfer already exists.`))
          case 'DFSP_CLOSED':
            return Helper.failure(new Error(`withdrawPrepare() failed - the dfsp account is closed.`))
          case 'UNKNOWN':
            const statusStr = CreateTransferStatus[firstError.status]
            return Helper.failure(new Error(`withdrawPrepare() failed with error: ${statusStr}.`))
        }
      }

      await this.metaStore.updateChangedDateSettlement(cmd.dfspId, cmd.currency, new Date())

      return Helper.successEmpty()
    } catch (err: any) {
      return Helper.failure(err)
    }
  }

  public async withdrawCommit(cmd: WithdrawCommitCommand): Promise<WithdrawCommitResponse> {
    assert(cmd.transferId)

    try {
      const transfers: Array<Transfer> = [
        // Commit the withdrawal.
        {
          ...Helper.createTransferTemplate,
          id: id(),
          pending_id: Helper.fromMojaloopId(cmd.transferId),
          debit_account_id: 0n,
          credit_account_id: 0n,
          amount: amount_max,
          ledger: 0,
          code: TransferCode.Withdraw,
          flags: TransferFlags.post_pending_transfer
        },
      ]

      const createTransfersResult = await this.deps.client.createTransfers(transfers)
      let retryAccountWasClosed = false
      const fatalErrors: Array<TransferFailureResult<WithdrawCommitFailureType>> = []
      createTransfersResult.forEach((result, idx) => {
        // Ignore noisy errors
        if (result.status === CreateTransferStatus.linked_event_failed) return
        if (result.status === CreateTransferStatus.created) return

        if (idx === 0) {
          switch (result.status) {
            case CreateTransferStatus.debit_account_already_closed:
              // This is retryable, we need to open the account and close it again.
              retryAccountWasClosed = true
              return
            case CreateTransferStatus.pending_transfer_not_found:
              fatalErrors.push({ type: 'NOT_FOUND', ...result })
              return
            case CreateTransferStatus.pending_transfer_already_posted:
              fatalErrors.push({ type: 'ALREADY_COMMITTED', ...result })
              return
            case CreateTransferStatus.pending_transfer_already_voided:
              fatalErrors.push({ type: 'ALREADY_ABORTED', ...result })
              return
          }
        }

        throw new Error(`unhandled transfer error: ${idx}, ${CreateTransferStatus[result.status]}`)
      })

      if (retryAccountWasClosed) {
        return this.withdrawCommitClosedAccount(cmd)
      }

      // Backwards compatibility: always return success.
      return Helper.successEmpty()
    } catch (err) {
      return Helper.failure(err)
    }
  }

  /**
   * The same as withdrawCommit, but we atomically (1) reopen the closed account, (2) post the
   * pending transfer to apply the withdrawal, (3) reclose the account.
   */
  private async withdrawCommitClosedAccount(cmd: WithdrawCommitCommand):
    Promise<WithdrawCommitResponse> {

    try {
      const idPendingWithdrawal = Helper.fromMojaloopId(cmd.transferId)
      const transferPendingWithdrawal = await this.client.lookupTransfers([idPendingWithdrawal])
      assert(
        transferPendingWithdrawal.length === 1,
        `Expected only 1 transfer for id: ${idPendingWithdrawal}.`
      )
      const accountIdUnrestricted = transferPendingWithdrawal[0].debit_account_id
      const {
        currency
      } = await this.metaStore.lookupDfspCurrencyByAccountId2(accountIdUnrestricted)
      const currencyConfig = await this.metaStore.getCurrencyConfig(currency.currency)

      // Look up the closing transfer.
      const closingTransfers = (await this.deps.client.getAccountTransfers({
        account_id: accountIdUnrestricted,
        user_data_128: 0n,
        user_data_64: 0n,
        user_data_32: 0,
        code: TransferCode.Close_Account,
        timestamp_min: 0n,
        timestamp_max: 0n,
        limit: 10,
        flags: AccountFilterFlags.credits |
          AccountFilterFlags.reversed,
      })).filter(transfer => transfer.flags & TransferFlags.closing_credit)

      if (closingTransfers.length === 0) {
        const error = new Error(`withdrawCommitClosedAccount tried to reopen a closed account but`
          + ` no closing transfer found.`
        )
        return Helper.failure(error)
      }
      const lastClosingTransfer = closingTransfers[0]
      const transfers = [
        // Void the closing transfer to reopen this account.
        {
          ...LedgerTigerBeetleHelper.createTransferTemplate,
          id: id(),
          pending_id: lastClosingTransfer.id,
          debit_account_id: currency.unrestrictedLock,
          credit_account_id: currency.unrestricted,
          amount: 0n,
          ledger: currencyConfig.idOperation,
          code: TransferCode.Close_Account,
          flags: TransferFlags.linked | TransferFlags.void_pending_transfer
        },
        // Apply the withdrawal
        {
          ...Helper.createTransferTemplate,
          id: id(),
          pending_id: idPendingWithdrawal,
          debit_account_id: 0n,
          credit_account_id: 0n,
          amount: amount_max,
          ledger: 0,
          code: TransferCode.Withdraw,
          flags: TransferFlags.linked | TransferFlags.post_pending_transfer
        },
        // Close the account again
        {
          ...LedgerTigerBeetleHelper.createTransferTemplate,
          id: id(),
          debit_account_id: currency.unrestrictedLock,
          credit_account_id: currency.unrestricted,
          amount: 0n,
          ledger: currencyConfig.idOperation,
          code: TransferCode.Close_Account,
          flags: TransferFlags.pending | TransferFlags.closing_credit
        }
      ]
      const transferResults = await this.deps.client.createTransfers(transfers)
      transferResults.forEach((result, idx) => {
        if (result.status === CreateTransferStatus.created) return
        if (result.status === CreateTransferStatus.linked_event_failed) return

        throw new Error(`Unhandled transfer error: ${idx}, ${CreateTransferStatus[result.status]}.`)
      })

      return Helper.successEmpty()
    } catch (error: any) {
      return Helper.failure(error)
    }
  }

  public async withdrawAbort(cmd: WithdrawAbortCommand): Promise<WithdrawAbortResponse> {
    assert(cmd.transferId)

    try {
      const transfers: Array<Transfer> = [
        // Abort the withdrawal
        {
          ...Helper.createTransferTemplate,
          id: id(),
          pending_id: Helper.fromMojaloopId(cmd.transferId),
          debit_account_id: 0n,
          credit_account_id: 0n,
          amount: 0n,
          ledger: 0,
          code: TransferCode.Withdraw,
          flags: TransferFlags.void_pending_transfer
        },
      ]

      const createTransfersResult = await this.deps.client.createTransfers(transfers)
      const fatalErrors: Array<TransferFailureResult<WithdrawAbortFailureType>> = []
      createTransfersResult.forEach((result, idx) => {
        if (result.status === CreateTransferStatus.created) return

        if (idx === 0) {
          switch (result.status) {
            case CreateTransferStatus.pending_transfer_not_found:
              fatalErrors.push({ type: 'NOT_FOUND', ...result })
              return
            case CreateTransferStatus.pending_transfer_already_posted:
              fatalErrors.push({ type: 'ALREADY_COMMITTED', ...result })
              return
            case CreateTransferStatus.pending_transfer_already_voided:
              fatalErrors.push({ type: 'ALREADY_ABORTED', ...result })
              return
          }
        }

        throw new Error(`unhandled transfer error: ${idx}, ${CreateTransferStatus[result.status]}`)
      })

      // Backwards compatibility: always return success.
      return Helper.successEmpty()
    } catch (error) {
      return Helper.failure(error)
    }
  }

  /**
   * @method getHubAccounts
   * 
   * @description There is no concept of a 'Hub Account' in the TigerBeetle implementation, but to 
   * keep backwards compatbility, we return mock Hub accounts.
   */
  public async getHubAccounts(_: AnyQuery): Promise<HubAccountResponse> {
    try {
      const legacyHubCurrencies = await this.metaStore.getLegacyHubCurrenciesAll()
      const accounts: Array<LegacyLedgerAccount> = []
      legacyHubCurrencies.forEach(currency => {
        accounts.push({
          id: BigInt(currency.id),
          ledgerAccountType: currency.accountType,
          currency: currency.currency,
          isActive: true,
          changedDate: currency.changedDate,
          createdDate: currency.createdDate,
          value: 0,
          reservedValue: 0,
        })
      })

      // Backwards compatibility. We don't store the Hub's created date in LedgerTigerBeetle,
      // but return the date of the first account created.
      let createdDate = new Date(0)
      if (legacyHubCurrencies.length > 0) {
        createdDate = legacyHubCurrencies[0].createdDate
      }

      return {
        type: 'SUCCESS',
        createdDate,
        accounts: accounts
      }
    } catch (error: any) {
      return Helper.failure(error)
    }
  }

  public async getDfsp(query: { dfspId: string; }):
    Promise<QueryResultWithNotFound<LegacyLedgerDfsp>> {
    try {
      let dfspRoot: DfspRoot | null
      // Backwards compatibility.
      try {
        dfspRoot = await this.metaStore.getDfspRoot(query.dfspId)
      } catch (err) {
        return {
          type: 'NOT_FOUND',
          error: new Error(`Dfsp not found for dfspId: ${query.dfspId}`)
        }
      }
      const dfspCurrencies = await this.metaStore.getDfspCurrencies(query.dfspId)
      if (dfspCurrencies.length === 0) {
        return {
          type: 'NOT_FOUND',
          error: new Error(`Dfsp not found for dfspId: ${query.dfspId}`)
        }
      }
      const dfspCurrencyMap = Helper.toMapByDfspAndCurrency(dfspCurrencies)

      // For this query we need:
      // 1. dfspRoot for the DFSP
      // 2. The dfspCurrencies for the DFSP
      // 3. Iterate through all dfspCurrencies and get the TigerBeetle Account ids (we're currently
      //    doing this in 2 steps).
      // 4. Lookup Accounts in TigerBeetle
      // 5. Join it all together into a 'virtual' POSITION and SETTLEMENT Account.
      assert(dfspRoot)
      const rootAccount = (await this.internalDfspRoots([dfspRoot]))[0]
      const internalLedgerAccounts = await this.internalDfspCurrencies(dfspCurrencies)

      // Group by currency and convert to legacy accounts.
      const internalLedgerAccountsPerCurrency = internalLedgerAccounts.reduce((acc, curr) => {
        (acc[curr.currency] = acc[curr.currency] || []).push(curr)
        return acc
      }, {} as Record<string, Array<InternalDfspCurrency>>);

      // Lookup the currencies.
      const currencyConfigs = await this.metaStore.getCurrencyConfigsMap()
      const legacyLedgerAccounts = Object.entries(internalLedgerAccountsPerCurrency)
        .flatMap(([currency, accounts]) => {
          const currencyLedger = currencyConfigs[currency]
          assert(currencyLedger)

          const dfspCurrency = dfspCurrencyMap[`${query.dfspId}:${currency}`]
          assert(dfspCurrency)

          const legacyAccounts = this._fromInternalAccountsToLegacyLedgerAccounts(
            accounts, currencyLedger, dfspCurrency
          )
          // Strip the values for backwards compatibility.
          const legacyAccountsNoValue = legacyAccounts.map((acc: any) => {
            delete acc['reservedValue']
            delete acc['value']
            delete acc['changedDate']

            return acc as LegacyLedgerAccountNoValue
          })

          return legacyAccountsNoValue
        })

      // Backwards compatibility, sort by createdDate, then Currency, then ledgerAccountType.
      legacyLedgerAccounts.sort(Helper.legacyAccountComparator)

      const dfspCreatedDate = new Date(Number(rootAccount.user_data_64))
      if (Number.isNaN(dfspCreatedDate.getTime())) {
        throw new Error(`expected dfspMasterAccount.user_data_64 to contain a valid ms timestamp.`)
      }
      // Backwards compatibility. Past implementations only store seconds, but we store ms.
      dfspCreatedDate.setMilliseconds(0)

      const ledgerDfsp: LegacyLedgerDfsp = {
        name: query.dfspId,
        isActive: !(rootAccount.flags & AccountFlags.closed),
        // Created Date of the DFSP is on the user_data_64 of the master account.
        created: dfspCreatedDate,
        accounts: legacyLedgerAccounts,
        isProxy: dfspRoot.isProxy
      }

      return {
        type: 'SUCCESS',
        result: ledgerDfsp
      }
    } catch (error: any) {
      return Helper.failure(error)
    }
  }

  /**
   * Given a list of DfspRoot accounts metadata, lookup the TigerBeetle Account.
   */
  private async internalDfspRoots(dfspRoots: Array<DfspRoot>): Promise<Array<InternalDfspRoot>> {
    const rootAccountIds = dfspRoots.map(meta => meta.id)
    const accountResult = await Helper.safeLookupAccounts(this.deps.client, rootAccountIds)
    if (accountResult.type === 'FAILURE') {
      logger.error(`internalDfspRoots() - failed with error: ${accountResult.error.message}`)
      throw accountResult.error
    }

    return accountResult.result.map((account, idx) => {
      const meta = dfspRoots[idx]
      assert(meta)

      return {
        ...account,
        dfspId: meta.dfspId,
        isProxy: meta.isProxy,
      }
    })
  }

  /**
   * Given a list of DfspCurrencies, lookup the accounts in TigerBeetle.
   */
  private async internalDfspCurrencies(dfspCurrencies: Array<DfspCurrency>):
    Promise<Array<InternalDfspCurrency>> {
    // Flat map.
    const buildKey = (dfspId: string, currency: string, code: AccountCode) =>
      `${dfspId};${currency};${code}`
    const dfspIdMap: Record<string, null> = {}
    const accountKeys: Array<string> = []
    const accountIds: Array<bigint> = []

    dfspCurrencies.forEach(dfspCurrency => {
      dfspIdMap[dfspCurrency.dfspId] = null
      const keys = [
        buildKey(dfspCurrency.dfspId, dfspCurrency.currency, AccountCode.Deposit),
        buildKey(dfspCurrency.dfspId, dfspCurrency.currency, AccountCode.Unrestricted),
        buildKey(dfspCurrency.dfspId, dfspCurrency.currency, AccountCode.Clearing_Credit),
        buildKey(dfspCurrency.dfspId, dfspCurrency.currency, AccountCode.Restricted),
        buildKey(dfspCurrency.dfspId, dfspCurrency.currency, AccountCode.Reserved),
        buildKey(dfspCurrency.dfspId, dfspCurrency.currency, AccountCode.Return),
        buildKey(dfspCurrency.dfspId, dfspCurrency.currency, AccountCode.Committed_Outgoing),
        buildKey(dfspCurrency.dfspId, dfspCurrency.currency, AccountCode.Unrestricted_Lock),
        buildKey(dfspCurrency.dfspId, dfspCurrency.currency, AccountCode.Clearing_Setup),
        buildKey(dfspCurrency.dfspId, dfspCurrency.currency, AccountCode.Clearing_Limit),
      ]
      const ids = [
        dfspCurrency.deposit,
        dfspCurrency.unrestricted,
        dfspCurrency.clearingCredit,
        dfspCurrency.restricted,
        dfspCurrency.reserved,
        dfspCurrency.return,
        dfspCurrency.commitedOutgoing,
        dfspCurrency.unrestrictedLock,
        dfspCurrency.clearingSetup,
        dfspCurrency.clearingLimit,
      ]

      accountKeys.push(...keys)
      accountIds.push(...ids)
    })
    const dfspIds = Object.keys(dfspIdMap)
    logger.debug(`internalDfspCurrencies() - found: ${dfspIds.length} unique dfsps.`)

    assert(accountIds.length < 8000, 'Exceeded maximum number of accounts.')

    // Look up TigerBeetle Accounts
    const accountResult = await Helper.safeLookupAccounts(this.deps.client, accountIds)
    if (accountResult.type === 'FAILURE') {
      logger.error(`internalDfspCurrencies() - failed with error: ${accountResult.error.message}`)
      throw accountResult.error
    }

    const internalLedgerAccounts: Array<InternalDfspCurrency> = []
    for (let idx = 0; idx < accountResult.result.length; idx++) {
      const key = accountKeys[idx]
      const [dfspId, currency, accountCodeStr] = key.split(';')
      assert(dfspId)
      assert(currency)
      assert(accountCodeStr)
      const accountCode = parseInt(accountCodeStr) as AccountCode
      const tigerbeetleAccount = accountResult.result[idx]

      internalLedgerAccounts.push({
        dfspId,
        currency,
        accountCode,
        ...tigerbeetleAccount
      })
    }

    return internalLedgerAccounts
  }

  /**
   * @description Map from an internal TigerBeetle Ledger representation of a LedgerAccount to a
   *   backwards compatible representation.
   */
  private _fromInternalAccountsToLegacyLedgerAccounts(
    input: Array<InternalDfspCurrency>,
    currencyLedger: CurrencyConfig,
    dfspCurrency: DfspCurrency
  ):
    Array<LegacyLedgerAccount> {

    const accounts: Array<LegacyLedgerAccount> = []
    const currencies = [...new Set(input.map(item => item.currency))]
    input.map(internalAccount => internalAccount.currency)
    assert.equal(currencies.length, 1, '_fromInternalAccountsToLegacyLedgerAccounts expects accounts of only 1 currency at a time.')
    const currency = currencies[0]

    const accountUnrestricted = input.find(acc => acc.accountCode === AccountCode.Unrestricted)
    assert(accountUnrestricted, 'could not find unrestricted account')

    const accountRestricted = input.find(acc => acc.accountCode === AccountCode.Restricted)
    assert(accountRestricted, 'could not find restricted account')

    const accountDeposit = input.find(acc => acc.accountCode === AccountCode.Deposit)
    assert(accountDeposit, 'could not find deposit account')

    const accountClearingCredit = input.find(acc => acc.accountCode === AccountCode.Clearing_Credit)
    assert(accountClearingCredit, 'could not find clearing credit account')

    // Legacy Settlement Balance: How much Dfsp has available to settle.
    // Was a negative number in the legacy API once the dfsp had deposited funds.
    const legacySettlementBalancePosted = (accountDeposit.debits_posted - accountDeposit.credits_posted) * -1n
    // TODO(LD): This doesn't make any more sense, since we won't use pending/posted
    const legacySettlementBalancePending = (accountDeposit.debits_pending - accountDeposit.credits_pending) * -1n

    // Legacy Position Balance: How much Dfsp is owed or how much this Dfsp owes.
    const clearingBalancePosted = accountUnrestricted.credits_posted - accountUnrestricted.debits_posted
      + accountRestricted.credits_posted - accountRestricted.debits_posted
      + accountClearingCredit.credits_posted - accountClearingCredit.debits_posted

    // instead this should be the net credit balance of the Reserved account
    const clearingBalancePending = accountUnrestricted.credits_pending - accountUnrestricted.debits_pending
    const legacyPositionBalancePosted = (legacySettlementBalancePosted + clearingBalancePosted) * BigInt(-1)
    const legacyPositionBalancePending = (legacySettlementBalancePending + clearingBalancePending) * BigInt(-1)

    // Funds withdrawal internally uses Pending/Posted, but doesn't expose this in the API
    const settlementValue = (accountDeposit.debits_posted - accountDeposit.credits_pending
      - accountDeposit.credits_posted) * -1n

    accounts.push({
      id: accountUnrestricted.id,
      ledgerAccountType: 'POSITION',
      currency,
      isActive: !((accountUnrestricted.flags & AccountFlags.closed) === AccountFlags.closed),
      // TODO: This might diverge given that we have just 1 dfspCurrency per virtual POSITION and 
      // SETTLEMENT account
      changedDate: dfspCurrency.changedDatePosition,
      createdDate: dfspCurrency.createdDate,
      value: Helper.toRealAmount(legacyPositionBalancePosted, currencyLedger.assetScale),
      reservedValue: Helper.toRealAmount(legacyPositionBalancePending, currencyLedger.assetScale),
    })

    accounts.push({
      id: accountDeposit.id,
      ledgerAccountType: 'SETTLEMENT',
      currency,
      isActive: !((accountDeposit.flags & AccountFlags.closed) === AccountFlags.closed),
      // TODO: This might diverge given that we have just 1 dfspCurrency per virtual POSITION and
      // SETTLEMENT account
      changedDate: dfspCurrency.changedDateSettlement,
      createdDate: dfspCurrency.createdDate,
      // TODO: Set this to match the LedgerSQL, but I think ledgerSQL is wrong!
      value: Helper.toRealAmount(settlementValue, currencyLedger.assetScale),
      // value: 0,
      reservedValue: 0,
    })

    return accounts.sort(Helper.legacyAccountComparator)
  }

  public async getAllDfsps(_: AnyQuery): Promise<QueryResult<GetAllDfspsResponse>> {
    try {
      // Look up all metadata: 
      // 1. Master Accounts joined with DfspCurrencies
      const result = await this.metaStore.queryDfspRootsWithCurrencies()

      // Join together all TB Accounts to look up into a single account array.
      const rootAccounts = await this.internalDfspRoots(result.dfspRoots)
      const internalLedgerAccounts = await this.internalDfspCurrencies(result.dfspCurrencies)

      // Lookup the currencies //TODO: we can put this in the same query as above.
      const currencyLedgerMap = await this.metaStore.getCurrencyConfigsMap()

      // Initialize per dfsp.
      const internalAccountsPerDfsp: Record<string, Array<InternalDfspCurrency>> = rootAccounts.reduce((acc, curr) => {
        acc[curr.dfspId] = []
        return acc
      }, {} as Record<string, Array<InternalDfspCurrency>>)
      internalLedgerAccounts.forEach(account => {
        internalAccountsPerDfsp[account.dfspId].push(account)
      })
      const accountsPerDfsp: Record<string, Array<LegacyLedgerAccountNoValue>> = result.dfspRoots.reduce((acc, curr) => {
        acc[curr.dfspId] = []
        return acc
      }, {} as Record<string, []>)
      Object.entries(internalAccountsPerDfsp).flatMap(([dfspId, accounts]) => {
        const dfspCurrencies = [... new Set(accounts.map(account => account.currency))]

        // Now group the accounts by currency.
        dfspCurrencies.forEach(currency => {
          const accountsPerCurrency = accounts.filter(acc => acc.currency === currency)
          const currencyLedger = currencyLedgerMap[currency]
          assert(currencyLedger)

          const dfspCurrency = result.dfspCurrencies.find(meta =>
            meta.currency === currency && meta.dfspId === dfspId
          )
          assert(dfspCurrency)

          const legacyAccounts = this._fromInternalAccountsToLegacyLedgerAccounts(
            accountsPerCurrency, currencyLedger, dfspCurrency
          )
          // Strip the values for backwards compatibility.
          const legacyAccountsNoValue = legacyAccounts.map((acc: any) => {
            delete acc['reservedValue']
            delete acc['value']
            delete acc['changedDate']

            return acc as LegacyLedgerAccountNoValue
          })
          accountsPerDfsp[dfspId].push(...legacyAccountsNoValue)
        })
      })

      const dfsps: Array<LegacyLedgerDfsp> = []
      rootAccounts.forEach(root => {
        const created = new Date(Number(root.user_data_64))
        // Legacy has accuracy only to seconds.
        created.setMilliseconds(0)

        const accounts = accountsPerDfsp[root.dfspId]
        accounts.sort(Helper.legacyAccountComparator)

        dfsps.push({
          name: root.dfspId,
          isActive: !((root.flags & AccountFlags.closed) === AccountFlags.closed),
          created,
          accounts,
          isProxy: root.isProxy,
        })
      })

      return {
        type: 'SUCCESS',
        result: {
          dfsps
        }
      }
    } catch (error: any) {
      return {
        type: 'FAILURE',
        error
      }
    }
  }

  public async getDfspAccounts(query: GetDfspAccountsQuery): Promise<DfspAccountResponse> {
    try {
      const dfspCurrenciesResult = await this.metaStore.getDfspCurrency(query.dfspId, query.currency)
      if (dfspCurrenciesResult.type === 'NOT_FOUND') {
        return {
          // Backwards compatibility. This used to be a failure.
          type: 'FAILURE',
          error: new Error(`No dfspAccount found for dfspId: ${query.dfspId}, currency: ${query.currency}.`)
        }
      }
      if (dfspCurrenciesResult.type === 'FAILURE') {
        return dfspCurrenciesResult
      }
      const currency = await this.metaStore.getCurrencyConfig(query.currency)
      const internalDfspCurrencies = await this.internalDfspCurrencies([dfspCurrenciesResult.result])
      const legacyAccounts = this._fromInternalAccountsToLegacyLedgerAccounts(
        internalDfspCurrencies, currency, dfspCurrenciesResult.result
      )

      return {
        type: 'SUCCESS',
        accounts: legacyAccounts
      }
    } catch (error: any) {
      return Helper.failure(error)
    }
  }

  public async getAllDfspAccounts(query: GetAllDfspAccountsQuery): Promise<DfspAccountResponse> {
    try {
      await this.metaStore.getDfspRoot(query.dfspId)
      // Lookup all dfspCurrencies for the dfsp.
      // Now need to iterate over the currencies for this dfsp.
      const dfspCurrencies = await this.metaStore.getDfspCurrencies(query.dfspId)
      if (dfspCurrencies.length === 0) {
        return {
          type: 'FAILURE',
          error: new Error(`No dfspAccounts found for dfspId: ${query.dfspId}.`)
        }
      }
      const internalLedgerAccounts = await this.internalDfspCurrencies(dfspCurrencies)
      const currencyConfigs = await this.metaStore.getCurrencyConfigsMap()

      const internalLedgerAccountsPerCurrency = internalLedgerAccounts.reduce((acc, ledgerAccount) => {
        (acc[ledgerAccount.currency] = acc[ledgerAccount.currency] || []).push(ledgerAccount)
        return acc
      }, {} as Record<string, Array<InternalDfspCurrency>>);

      const accounts = Object.entries(internalLedgerAccountsPerCurrency)
        .flatMap(([currency, accounts]) => {
          const currencyLedger = currencyConfigs[currency]
          assert(currencyLedger)
          const dfspCurrency = dfspCurrencies.find(meta => meta.currency === currency)
          assert(dfspCurrency)
          return this._fromInternalAccountsToLegacyLedgerAccounts(accounts, currencyLedger, dfspCurrency)
        })
        .sort(Helper.legacyAccountComparator)

      return {
        type: 'SUCCESS',
        accounts
      }
    } catch (error: any) {
      return {
        type: 'FAILURE',
        error
      }
    }
  }

  /**
   * Gets a detailed account balance of all dfsp accounts across all currencies.
   */
  public async getAllDfspAccountsExtended(): Promise<Record<string, Array<LedgerAccount>>> {
    const { dfspCurrencies } = await this.metaStore.queryDfspRootsWithCurrencies()
    const dfspIds = [...new Set(dfspCurrencies.map(dfspCurrency => dfspCurrency.dfspId))]
    const currencies = [...new Set(dfspCurrencies.map(dfspCurrency => dfspCurrency.currency))]

    const results: Record<string, Array<LedgerAccount>> = {}
    const internalLedgerAccounts = await this.internalDfspCurrencies(dfspCurrencies)
    dfspIds.forEach(dfspId => {
      const dfspCurrencyAccounts: Array<LedgerAccount> = []
      currencies.forEach(currency => {
        const internalLedgerAccountsPerCurrency = internalLedgerAccounts
          .filter(account => account.dfspId === dfspId && account.currency === currency)

        if (internalLedgerAccountsPerCurrency.length === 0) return
        // If we have _some_ ledger accounts, we should have them all.
        assert(internalLedgerAccountsPerCurrency.length === 10,
          `Expected dfsp + currency: ${dfspId}, ${currency} to have 10 accounts.`
        )

        dfspCurrencyAccounts.push(...Helper.toLedgerAccount(internalLedgerAccountsPerCurrency))
      })
      results[dfspId] = dfspCurrencyAccounts
    })

    return results
  }

  public async setNetDebitCap(cmd: SetNetDebitCapCommand): Promise<CommandResult<void>> {
    assert(cmd.currency)
    assert(cmd.dfspId)

    try {
      const currencyConfig = await this.metaStore.getCurrencyConfig(cmd.currency)
      let amountNetDebitCap: bigint
      switch (cmd.netDebitCapType) {
        case 'LIMITED': {
          assert(typeof cmd.amount === 'number')
          amountNetDebitCap = Helper.toTigerBeetleAmount(cmd.amount, currencyConfig.assetScale)
          break;
        }
        case 'UNLIMITED': {
          amountNetDebitCap = 0n
          break;
        }
      }
      const dfspCurrencyResult = await this.metaStore.getDfspCurrency(cmd.dfspId, cmd.currency)
      if (dfspCurrencyResult.type === 'NOT_FOUND') {
        return Helper.failure(new Error(`no dfspId + currency found: ${cmd.dfspId} + ${cmd.currency}`))
      }
      if (dfspCurrencyResult.type === 'FAILURE') {
        return Helper.failure(dfspCurrencyResult.error)
      }
      const dfspCurrency = dfspCurrencyResult.result

      const transfers = this.helper.buildTranfersSetNetDebitCap(
        dfspCurrency,
        currencyConfig,
        amountNetDebitCap,
        cmd.netDebitCapType,
        cmd.netDebitCapType === 'LIMITED' ? cmd.alarmPercentage : 0,
      )
      const createTransfersResults = await this.deps.client.createTransfers(transfers)
      const fatalErrors: Array<TransferFailureResult<SetNetDebitCapFailureType>> = []

      createTransfersResults.forEach((result, idx) => {
        // Ignore noisy statuses.
        if (result.status === CreateTransferStatus.linked_event_failed) return
        if (result.status === CreateTransferStatus.created) return

        throw new Error(`unhandled transfer status at index: ${idx}, ` +
          `${CreateTransferStatus[result.status]}`
        )
      })

      if (fatalErrors.length > 0) {
        const firstError = fatalErrors[0]
        return {
          type: 'FAILURE',
          error: new Error(`setNetDebitCap() failed with error: ${CreateTransferStatus[firstError.status]}`)
        }
      }

      return Helper.successEmpty()
    } catch (err) {
      return Helper.failure(err)
    }
  }

  public async getNetDebitCap(query: GetNetDebitCapQuery):
    Promise<QueryResultWithNotFound<LegacyLimit>> {
    assert(query.currency)
    assert(query.dfspId)

    // Backwards compatibility - if the currency isn't doesn't exist return NOT_FOUND instead of
    // throwing an error
    let currency
    try {
      currency = await this.metaStore.getCurrencyConfig(query.currency)
    } catch (err: any) {
      return {
        type: 'NOT_FOUND',
        error: new Error(`failed to get currency: ${query.currency}.`)
      }
    }

    try {
      assert(currency)
      const netDebitCapResult = await this.getInternalNetDebitCap(query.dfspId, query.currency)
      if (netDebitCapResult.type === 'FAILURE') {
        return {
          type: 'FAILURE',
          error: netDebitCapResult.error
        }
      }

      if (netDebitCapResult.type === 'NOT_FOUND') {
        return {
          type: 'NOT_FOUND',
          error: netDebitCapResult.error
        }
      }
      const netDebitCap = netDebitCapResult.result

      // Backwards compatability: LedgerTigerBeetle sees this internally as an Unlimited limit,
      // but to match the Admin API we consider it a missing limit.
      if (netDebitCap.type === 'UNLIMITED') {
        return {
          type: 'NOT_FOUND',
          error: ErrorHandler.Factory.createFSPIOPError(
            ErrorHandler.Enums.FSPIOPErrorCodes.ID_NOT_FOUND,
            `getNetDebitCap() - no limits found for dfspId: ${query.dfspId},` +
            `currency: ${query.currency}, type: 'NET_DEBIT_CAP`
          )
        }
      }
      const limit: LegacyLimit = {
        type: "NET_DEBIT_CAP",
        value: Helper.toRealAmount(netDebitCap.amount, currency.assetScale),
        alarmPercentage: netDebitCap.alarmPercentage,
      }

      return {
        type: 'SUCCESS',
        result: limit
      }
    } catch (err) {
      return Helper.failure(err)
    }
  }

  public async getNetDebitCaps(query: GetNetDebitCapsQuery):
    Promise<QueryResultWithNotFound<Array<LegacyLimitItem>>> {
    assert(query.dfspId)

    // Backwards compatibility, return NOT_FOUND if the dfsp does not exist.
    try {
      await this.metaStore.getDfspRoot(query.dfspId)
    } catch (err) {
      return {
        type: 'NOT_FOUND',
        error: new Error(`Dfsp not found for id: ${query.dfspId}.`)
      }
    }

    try {
      const dfspCurrencies = await this.metaStore.getDfspCurrencies(query.dfspId)
      const currencies = dfspCurrencies.map(dfspCurrency => dfspCurrency.currency)
      const netDebitCaps: Array<LegacyLimitItem> = []

      // Backwards compatibility. If the account is closed, filter it out.
      const unrestrictedAccountIds = dfspCurrencies.map(dfspCurrency => dfspCurrency.unrestricted)
      const accounts = await this.client.lookupAccounts(unrestrictedAccountIds)
      assert.equal(unrestrictedAccountIds.length, accounts.length, 'getNetDebitCaps() - missing accounts in TigerBeetle.')

      for (let idx = 0; idx < currencies.length; idx++) {
        const currency = currencies[idx]
        assert(currency)
        const accountUnrestricted = accounts[idx]
        assert(accountUnrestricted)

        if ((accountUnrestricted.flags & AccountFlags.closed) === AccountFlags.closed) {
          continue
        }

        // TODO: optimize me for bulk lookup!
        const netDebitCap = await this.getNetDebitCap({
          dfspId: query.dfspId, currency
        })
        if (netDebitCap.type === 'SUCCESS') netDebitCaps.push({ currency, limit: netDebitCap.result })
      }

      return {
        type: 'SUCCESS',
        result: netDebitCaps
      }
    } catch (err) {
      return Helper.failure(err)
    }
  }

  public async getNetDebitCapsForDfsps(dfsps: Array<string>): Promise<any> {
    return []
  }

  /**
   * Given a list of prepares and some context, validate each prepare. 
   * Returns an array with a result per prepare.
   */
  private prepareCheckValid(
    prepares: Array<PrepareHandlerInput>,
    context: ContextPayments,
    netDebitCaps: Array<NetDebitCap>
  ): Array<PrepareInternalStatus> {
    const dfspRootsMap = Helper.toMapBy(context.dfspRoots, item => item.dfspId)
    const dfspCurrenciesMap = Helper.toMapByDfspAndCurrency(context.dfspCurrencies)
    const netDebitCapsMap = Helper.toMapByDfspAndCurrency(netDebitCaps)

    const results: Array<PrepareInternalStatus> = []
    prepares.forEach(prepare => {
      const keyPayer = `${prepare.payload.payerFsp}:${prepare.payload.amount.currency}`
      const keyPayee = `${prepare.payload.payeeFsp}:${prepare.payload.amount.currency}`
      const rootPayer = dfspRootsMap[prepare.payload.payerFsp]
      const rootPayee = dfspRootsMap[prepare.payload.payeeFsp]
      const payer = dfspCurrenciesMap[keyPayer]
      const payee = dfspCurrenciesMap[keyPayee]
      const netDebitCapPayer = netDebitCapsMap[keyPayer]
      const netDebitCapPayee = netDebitCapsMap[keyPayee]

      let failValidation = false
      let failureReasons: Array<string> = []
      if (!payer) {
        failValidation = true
        failureReasons.push(`Payer proxy or participant not found: payer: ${prepare.payload.payerFsp}.`)
      }
      if (!payee) {
        failValidation = true
        failureReasons.push(`Payee proxy or participant not found: payee: ${prepare.payload.payeeFsp}.`)
      }

      // Backwards compatibility: Check that the net debit cap is defined for the participants.
      if (!netDebitCapPayer) {
        failValidation = true
        failureReasons.push(`Payer net debit cap not defined.`)
      }

      if (!netDebitCapPayee) {
        failValidation = true
        failureReasons.push(`Payee net debit cap not defined.`)
      }

      if (!rootPayer) {
        failValidation = true
        failureReasons.push(`Payer root account not found: payer: ${prepare.payload.payerFsp}.`)
      }

      if (!rootPayee) {
        failValidation = true
        failureReasons.push(`Payee root account not found: payee: ${prepare.payload.payeeFsp}.`)
      }

      if (prepare.payload.payerFsp === prepare.payload.payeeFsp) {
        failValidation = true
        failureReasons.push(`Payer FSP and Payee FSP should be different, unless on-us tranfers are allowed by the Scheme`)
      }

      const expirationMs = Date.parse(prepare.payload.expiration)
      if (isNaN(expirationMs)) {
        failValidation = true
        failureReasons.push(`invalid transfer expiration`)
      }
      const nowMs = (new Date()).getTime()
      if (nowMs > expirationMs) {
        failValidation = true
        failureReasons.push(`Expiration date already in the past.`)
      }

      if (failValidation) {
        // Backwards compatibility.
        failureReasons.sort()

        // Update the results.
        const errorFspiop = ErrorHandler.Factory.createFSPIOPError(
          ErrorHandler.Enums.FSPIOPErrorCodes.VALIDATION_ERROR,
          failureReasons.toString()
        )

        results.push({ tag: 'FAIL_VALIDATION', failureReasons })
        return
      }

      const payerLocation: ParticipantLocation = rootPayer.isProxy ? 'PROXY' : 'LOCAL'
      const payeeLocation: ParticipantLocation = rootPayee.isProxy ? 'PROXY' : 'LOCAL'

      results.push({ tag: 'OK', context: { payerLocation, payeeLocation } })
    })

    assert.equal(prepares.length, results.length)
    return results
  }

  private prepareCheckIdempotent(
    prepares: Array<PrepareHandlerInput>,
    context: ContextPayments,
    hashes: Array<number>
  ): Array<PrepareInternalStatus> {
    const results: Array<PrepareInternalStatus> = []
    prepares.forEach((prepare, idx) => {
      const hash = hashes[idx]
      const prepareMeta = context.prepareMetas[prepare.transferId]
      const fulfilMeta = context.fulfilMetas[prepare.transferId]
      const paymentMeta = context.paymentMetas[prepare.transferId]

      // Brand new Prepare.
      if (!prepareMeta && !paymentMeta) {
        // TODO: better typing!
        results.push({ tag: 'OK', context: { payerLocation: 'LOCAL', payeeLocation: 'LOCAL' } })
        return
      }

      assert(prepareMeta)
      // Seen the id, but the payload is different!
      if (prepareMeta.payloadHash !== hash) {
        results.push({ tag: 'MODIFIED', context: {} })
        return
      }

      // Already been finalized.
      if (prepareMeta.abortedAt) {
        results.push({
          tag: 'DUPLICATE_FINAL_ABORTED',
          context: {
            prepareMeta,
            fulfilMeta,
          }
        })
        return
      }
      if (fulfilMeta && fulfilMeta.fulfilment) {
        results.push({
          tag: 'DUPLICATE_FINAL_FULFILED',
          context: {
            prepareMeta,
            fulfilMeta,
            paymentMeta,
          }
        })
        return
      }

      // We've at least recorded the prepare, but don't know it's final state.
      // TigerBeetle response DUPLICATE_FINAL might override this, since between this check
      // and saving to TigerBeetle, the fulfilment might have come in. 
      results.push({
        tag: 'DUPLICATE_NON_FINAL',
        context: {}
      })
    })

    assert.equal(prepares.length, results.length)
    return results
  }

  /**
   * Prepare a batch of payments.
   * 
   * Performance characteristics:
   * 
   * Amplification factor = 8 (let's say 10 to be safe). That means that for the TigerBeetle batch
   * size of 8189 transfers, we can do 818 prepares per TigerBeetle batch.
   * If TigerBeetle can do 500,000 TPS, then we can reach a theoretical maximum of 50,000 Prepares
   * per second.
   * 
   * 1. Get the Dfsp + Payment context.                2x MySQL Round Trips.
   * 2. Look up the net debit caps.                    1x TigerBeetle Round Trip (best case).
   * 3. Save Payment context.                          2x MySQL Round Trips.
   * 4. Create TigerBeetle Transfers.                  1x TigerBeetle Round Trip.
   * 5. For the failed prepares, save abort timestamp. 1x MySQL Round Trips.
   * 
   * = 7 round trips per batch of 818 prepares.
   */
  public async prepare(prepares: Array<PrepareHandlerInput>):
    Promise<Array<PaymentPrepareResult>> {

    const dfspIds = [...new Set(
      prepares.map(prepare => [prepare.payload.payerFsp, prepare.payload.payeeFsp]).flat()
    )].sort()
    const currencies = [...new Set(prepares.map(prepare => prepare.payload.amount.currency))].sort()
    const prepareIds = [...new Set(prepares.map(prepare => prepare.transferId))].sort()

    const context = await this.metaStore.getPaymentContext(prepareIds, currencies, dfspIds)
    const netDebitCaps = Object.values(await this.getInternalNetDebitCaps())
    const prepareHashes = prepares.map(input => Helper.hashPrepare(input.payload))

    // Results are arrays matching the prepares list.
    const resultsValidation = this.prepareCheckValid(prepares, context, netDebitCaps)
    const resultsIdempotent = this.prepareCheckIdempotent(prepares, context, prepareHashes)
    assert.equal(prepares.length, resultsValidation.length)
    assert.equal(prepares.length, resultsIdempotent.length)

    // Save the results and inputs to the meta store.
    const prepareMetasToSave: Array<PrepareMeta> = []
    const paymentMetasToSave: Array<PaymentMeta> = []
    // Keep track of the original position of the prepare.
    const preparesOk: Array<{ prepare: PrepareHandlerInput, idx: number }> = []
    const hashesOk: Array<number> = []
    for (let idx = 0; idx < prepares.length; idx++) {
      const resultIdempotent = resultsIdempotent[idx]
      // Don't need to do anything if the idempotency check came back.
      // We've already seen this prepare.
      if (resultIdempotent.tag !== 'OK') continue

      const prepare = prepares[idx]
      const resultValidation = resultsValidation[idx]
      const payloadHash = prepareHashes[idx]
      if (resultValidation.tag !== 'OK') {
        // The prepare is invalid, but we still need to save it to ensure we don't allow it to succeed
        // in the future.
        prepareMetasToSave.push({ id: prepare.transferId, payloadHash, abortedAt: new Date() })
        continue
      }

      // Save the valid prepareMetas and transfer payload.
      prepareMetasToSave.push({ id: prepare.transferId, payloadHash })
      paymentMetasToSave.push(Helper.prepareDtoToPaymentMeta(
        prepare.payload, resultValidation.context
      ))

      // Mark as passed the valid and idempotency check.
      preparesOk.push({ idx, prepare })
      hashesOk.push(prepareHashes[idx])
    }
    await this.metaStore.savePreparesAndPayments(prepareMetasToSave, paymentMetasToSave)

    const transfers = this.helper.buildTransfersPrepare(
      preparesOk.map(item => item.prepare), context, hashesOk
    )
    const resultsTigerBeetle = await this.client.createTransfers(transfers)
    const resultsTigerBeetleSubset = this.helper.mapResultsPrepare(resultsTigerBeetle)

    // Project from results to the full sized array.
    const resultsCreateTransfers: Array<PrepareInternalStatus | undefined>
      = new Array(prepares.length).fill(undefined)
    preparesOk.forEach(({ prepare, idx }, idxSubset) => {
      resultsCreateTransfers[idx] = resultsTigerBeetleSubset[idxSubset]
    })

    const idsAborted: Array<string> = []
    const results: Array<PaymentPrepareResult> = []
    for (let idx = 0; idx < prepares.length; idx++) {
      const prepare = prepares[idx]
      const resultIdempotent = resultsIdempotent[idx]
      const resultValidation = resultsValidation[idx]
      const resultCreateTransfers = resultsCreateTransfers[idx]

      // Make sure we update the PrepareMetas to aborted.
      if (resultCreateTransfers) {
        switch (resultCreateTransfers.tag) {
          case 'FAIL_LIQUIDITY':
          case 'FAIL_ACCOUNT_CLOSED':
          case 'FAIL_OTHER':
            idsAborted.push(prepare.transferId)
            break;
        }
      }

      // Error order of precedence.
      let failure
      if (resultIdempotent.tag !== 'OK') {
        failure = resultIdempotent
      } else if (resultValidation.tag !== 'OK') {
        failure = resultValidation
      } else if (resultCreateTransfers && resultCreateTransfers?.tag !== 'OK') {
        failure = resultCreateTransfers
      }
      if (failure) {
        results.push(this.helper.mapPrepareInternalToPrepareResult2(prepare, failure))
        continue
      }

      // No errors found for this Prepare!
      assert(resultCreateTransfers)
      assert(resultCreateTransfers.tag === 'OK')
      const success = resultCreateTransfers
      results.push(this.helper.mapPrepareInternalToPrepareResult2(prepare, success))
    }
    assert.equal(prepares.length, results.length)
    await this.metaStore.attachPrepareMetaAbortedAt(
      idsAborted, idsAborted.map(id => new Date())
    )
    return results
  }

  public async fulfil(fulfils: Array<FulfilHandlerInput>): Promise<Array<PaymentFulfilResult>> {
    const fulfilIds = [...new Set(fulfils.map(fulfil => fulfil.transferId))].sort()
    const context = await this.metaStore.getPaymentContext(fulfilIds)
    const netDebitCaps = Object.values(await this.getInternalNetDebitCaps())
    const fulfilHashes = fulfils.map(input => Helper.hashFulfil(input.transferId, input.payload))

    // Results are arrays that line up with the fulfils.
    const resultsValidation = this.fulfilCheckValid(fulfils, context, netDebitCaps, fulfilHashes)
    const resultsIdempotent = this.fulfilCheckIdempotent(fulfils, context, fulfilHashes)
    assert.equal(fulfils.length, resultsValidation.length)
    assert.equal(fulfils.length, resultsIdempotent.length)

    const idsAborted: Array<string> = []
    const fulfilMetas: Array<FulfilMeta> = []
    // Keep track of the original position of the prepare.
    const fulfilsNext: Array<{ fulfil: FulfilHandlerInput, idx: number }> = []
    const hashesNext: Array<number> = []
    for (let idx = 0; idx < fulfils.length; idx++) {
      const resultValidation = resultsValidation[idx]
      const resultIdempotent = resultsIdempotent[idx]
      const fulfil = fulfils[idx]
      const hash = fulfilHashes[idx]

      assert(resultValidation)
      assert(resultIdempotent)
      assert(fulfil)
      assert(hash)

      fulfilMetas.push({ id: fulfil.transferId, payloadHash: hash })
      if (resultValidation.tag !== 'PASS_VALIDATION') {
        idsAborted.push(fulfil.transferId)
        continue
      }
      if (resultIdempotent.tag !== 'OK') {
        idsAborted.push(fulfil.transferId)
        continue
      }

      // Mark as passed the checks.
      fulfilsNext.push({ idx, fulfil })
      hashesNext.push(hash)
    }
    await this.metaStore.saveFulfilMetas(fulfilMetas)
    // TODO: if the prepare is expired, then we should make sure to void the pending payment.
    const transfers = this.helper.buildTransfersFulfil(
      fulfilsNext.map(item => item.fulfil), context, netDebitCaps, hashesNext
    )
    const resultsTigerBeetle = await this.client.createTransfers(transfers)
    const resultsTigerBeetleSubset = this.helper.mapResultsFulfil(
      resultsTigerBeetle, fulfilsNext.map(item => item.fulfil), fulfilMetas
    )

    // Project from results to the full sized array.
    const resultsCreateTransfers: Array<FulfilInternalStatus | undefined>
      = new Array(fulfils.length).fill(undefined)
    fulfilsNext.forEach(({ fulfil, idx }, idxSubset) => {
      resultsCreateTransfers[idx] = resultsTigerBeetleSubset[idxSubset]
    })

    const results: Array<PaymentFulfilResult> = []

    // Now we iterate through the different result arrays.
    const fulfilMetaUpdates: Array<FulfilMetaUpdate> = []
    for (let idx = 0; idx < fulfils.length; idx++) {
      const fulfil = fulfils[idx]
      const resultValidation = resultsValidation[idx]
      const resultIdempotent = resultsIdempotent[idx]
      assert(resultValidation)
      assert(resultIdempotent)

      const resultCreateTransfers = resultsCreateTransfers[idx]

      if (resultCreateTransfers && resultCreateTransfers.tag !== 'OK') {
        idsAborted.push(fulfil.transferId)
      }

      let failure
      // Preference order of errors, to match ledger-sql.
      if (resultValidation.tag === 'PREPARE_NOT_FOUND') {
        failure = resultValidation
      } else if (resultIdempotent.tag !== 'OK') {
        failure = resultIdempotent
      } else if (resultValidation.tag !== 'PASS_VALIDATION') {
        failure = resultValidation
      } else if (resultsCreateTransfers && resultCreateTransfers?.tag !== 'OK') {
        failure = resultCreateTransfers
      }
      if (failure) {
        results.push(this.helper.mapFulfilInternalToFulfilResult(fulfil, failure))
        continue
      }

      // No errors found for this Prepare!
      assert(resultCreateTransfers)
      assert(resultCreateTransfers.tag === 'OK')
      const success = resultCreateTransfers
      results.push(this.helper.mapFulfilInternalToFulfilResult(fulfil, success))

      if (fulfil.payload.transferState !== 'ABORTED') {
        assert(success.fulfilMeta.fulfilment)
        assert(success.fulfilMeta.fulfiledAt)
        fulfilMetaUpdates.push({
          id: fulfil.transferId,
          fulfilment: success.fulfilMeta.fulfilment,
          fulfiledAt: success.fulfilMeta.fulfiledAt,
        })
      }
    }

    assert.equal(fulfils.length, results.length)
    // TODO: can we combine these into 1 round trip?
    await this.metaStore.attachFulfilments(fulfilMetaUpdates)
    await this.metaStore.attachFulfilAborts(idsAborted, idsAborted.map(_ => new Date()))

    return results
  }

  private fulfilCheckValid(
    fulfils: Array<FulfilHandlerInput>,
    context: ContextPayments,
    netDebitCaps: Array<NetDebitCap>,
    hashes: Array<number>
  ): Array<FulfilInternalStatus> {
    const dfspRootsMap = Helper.toMapBy(context.dfspRoots, item => item.dfspId)
    const netDebitCapsMap = Helper.toMapByDfspAndCurrency(netDebitCaps)

    return fulfils.map((fulfil, idx) => {
      const hash = hashes[idx]
      assert(hash)

      const failureReasons: Array<string> = []
      const prepareMeta = context.prepareMetas[fulfil.transferId]
      if (!prepareMeta) {
        return {
          tag: 'PREPARE_NOT_FOUND',
          failureReasons: ['PrepareMeta not found']
        }
      }

      const paymentMeta = context.paymentMetas[fulfil.transferId]
      if (!paymentMeta) {
        return {
          tag: 'PREPARE_NOT_FOUND',
          failureReasons: ['PaymentMeta not found']
        }
      }

      if (prepareMeta.abortedAt) {
        return {
          tag: 'PREPARE_ALREADY_ABORTED',
          failureReasons: ['PrepareMeta was already aborted.']
        }
      }

      const rootPayer = dfspRootsMap[paymentMeta.payerId]
      const rootPayee = dfspRootsMap[paymentMeta.payeeId]
      const netDebitCapPayer = netDebitCapsMap[`${paymentMeta.payerId}:${paymentMeta.currency}`]
      const netDebitCapPayee = netDebitCapsMap[`${paymentMeta.payeeId}:${paymentMeta.currency}`]

      if (!rootPayer) failureReasons.push(`Payer DFSP '${paymentMeta.payerId}' not found`)
      if (!rootPayee) failureReasons.push(`Payee DFSP '${paymentMeta.payeeId}' not found`)
      if (!netDebitCapPayer) {
        failureReasons.push(`net debit cap not found for: ${paymentMeta.payerId} ` +
          `+ ${paymentMeta.currency}.`)
      }
      if (!netDebitCapPayee) {
        failureReasons.push(`net debit cap not found for: ${paymentMeta.payeeId} ` +
          `+ ${paymentMeta.currency}.`)
      }
      if (fulfil.callerDfspId !== paymentMeta.payeeId) {
        failureReasons.push(
          `Caller FSP '${fulfil.callerDfspId}' does not match payee '${paymentMeta.payeeId}'`
        )
      }
      if (fulfil.destinationDfspId !== paymentMeta.payerId) {
        failureReasons.push(
          `Destination FSP '${fulfil.destinationDfspId}' does not match ` +
          `payer '${paymentMeta.payerId}'`
        )
      }
      if (failureReasons.length > 0) {
        return { tag: 'FAIL_VALIDATION', failureReasons }
      }

      // Validate fulfilment matches condition.
      if (fulfil.payload.transferState !== 'ABORTED') {
        const fulfilmentResult = Helper.validateFulfilmentAndCondition(
          fulfil.payload.fulfilment,
          paymentMeta.ilpCondition
        )
        if (fulfilmentResult.type === 'FAIL') {
          return { tag: 'INVALID_FULFILMENT' }
        }
      }

      // Check the expiration of the prepare.
      // TODO: for forwarded prepares, we need to ignore the expiration.
      if (new Date() > paymentMeta.expiration) {
        return { tag: 'PREPARE_EXPIRED' }
      }

      return { tag: 'PASS_VALIDATION' }
    })
  }

  private fulfilCheckIdempotent(
    fulfils: Array<FulfilHandlerInput>,
    context: ContextPayments,
    hashes: Array<number>
  ): Array<FulfilInternalStatus> {

    return fulfils.map((fulfil, idx) => {
      const hash = hashes[idx]
      assert(hash)

      const fulfilMeta = context.fulfilMetas[fulfil.transferId]
      if (fulfilMeta) {
        if (fulfilMeta.payloadHash === hash) {
          if (fulfilMeta.fulfiledAt) {
            return { tag: 'ALREADY_FULFILLED', fulfilMeta }
          }
          if (fulfilMeta.abortedAt) {
            return { tag: 'ALREADY_ABORTED', fulfilMeta, timestamp: fulfilMeta.abortedAt }
          }
          throw new Error('fulfilMeta expected either abortedAt or fulfiledAt!')
        }
        else {
          return { tag: 'MODIFIED' }
        }
      }

      return { tag: 'OK', fulfilMeta }
    })
  }

  public async sweepTimedOut(now: Date): Promise<CommandResult<TimeoutResult>> {
    const start = await this.findOrCreateSweepStartDate()

    const paymentMetas = await this.metaStore.lookupPaymentsByExpiryBetween(start, now)
    const ids = paymentMetas.map(payment => payment.id)
    const context = await this.metaStore.getPaymentContext(ids)
    const netDebitCaps = Object.values(await this.getInternalNetDebitCaps())

    // Save the abortedAts for the payments?
    // I'm not 100% sure this is correct to do, but we need some way to record
    // the abortedAt for duplicate handling.
    await this.metaStore.attachPrepareMetaAbortedAt(ids, ids.map(_ => new Date()))

    // For each of the payment metas that might have expired, build an expiry linked chain of
    // payments.
    let transfers = this.helper.buildTransfersExpire(paymentMetas, context, netDebitCaps)
    const resultsCreateTransfers = await this.helper.createTransfersInBatches(this.client, transfers)
    const resultsTimeout = this.helper.mapResultsExpire(resultsCreateTransfers, paymentMetas)

    // Move the sweep bookmark so we don't try and expire these payments again. A payment cannot be
    // expired twice, so even if this step fails, and we don't record the bookmark, we can't 
    // accidentally expire a payment more than once. Worst case scenario, we miss sending a
    // notification.
    await this.moveSweepBookmark(now)

    const payments: Array<PaymentTimeout> = []
    resultsTimeout.forEach(result => {
      // If the payment was already ALREADY_EXPIRED or ALREADY_FULFILED, another handler got to it
      // first, we can safely ignore it.
      if (result.result !== 'OK') return
      payments.push({
        id: result.id,
        payerId: result.paymentMeta.payerId,
        payeeId: result.paymentMeta.payeeId,
        // In LedgerSql, we distinguished between `EXPIRED_PREPARED` and `RESERVED_TIMEOUT`.
        // `EXPIRED_PREPARED` was an intermediate state for when the prepare expired before the
        // position was reserved, which is impossible in LedgerTigerBeetle since preparing a payment
        // _is_ reserving the position.
        state: 'RESERVED_TIMEOUT',
      })
    })

    // TODO: For each dfsp that we touched, now schedule a sweep where we:
    /*
     DR dfsp_a:ctl    CR dfsp_a:Unrestricted void_pending_transfer     ;reopen closed account
     DR dfsp_a:Return CR dfsp_a:Unrestricted balancing_debit
     ...NDC Template
     DR dfsp_a:ctl    CR dfsp_a:Unrestricted closing_credit|pending    ;reclose account
     */

    return {
      type: 'SUCCESS',
      result: {
        intervalPayment: [start.getTime(), now.getTime()],
        intervalForex: [0, 0],
        payments,
        // Not currently implemented.
        forexes: [],
        paymentForwards: [],
        forexForwards: [],
      }
    }
  }

  /**
   * Look up the last Sweep_Bookmark transfer, which records the time until we last swept to.
   * If it doesn't exist, create a new one, and start at unix timestamp 0.
   */
  private async findOrCreateSweepStartDate(): Promise<Date> {
    // Lookup last sweep bookmark.
    const transfers = await this.client.queryTransfers({
      user_data_128: 0n,
      user_data_64: 0n,
      user_data_32: 0,
      ledger: 0,
      code: TransferCode.Sweep_Bookmark,
      timestamp_min: 0n,
      timestamp_max: 0n,
      limit: 8000,
      flags: QueryFilterFlags.reversed
    })

    if (transfers.length === 0) {
      const sweepStart = new Date(0)
      // No sweep bookmark created yet. Start at zero.
      const transfers = this.helper.buildTransfersTimeoutBookmark(sweepStart)
      const results = await this.client.createTransfers(transfers)
      this.helper.mapResultsTimeoutBookmark(results)

      return sweepStart
    }

    const sweepStart = new Date(Number(transfers[0].user_data_64))
    assert(sweepStart)

    return sweepStart
  }

  /**
   * Move the swept bookmark to this date by creating a new Transfer in the 
   * bookmarkCredit/bookmarkDebit accounts.
   */
  private async moveSweepBookmark(now: Date): Promise<void> {
    const transfers = this.helper.buildTransfersTimeoutBookmark(now)
    const results = await this.client.createTransfers(transfers)
    this.helper.mapResultsTimeoutBookmark(results)
  }

  public async lookupTransfer(query: LookupTransferQuery): Promise<LookupTransferQueryResponse> {
    throw new Error('Method not implemented.');
  }

  public async lookupTransfers(transferIds: Array<string>): Promise<Record<string, LookupTransferQueryResponse>> {
    if (transferIds.length === 0) {
      return {}
    }

    const tbIds = transferIds.map(Helper.fromMojaloopId)
    const idTransferMap: Record<string, Transfer | undefined> = {}
    const idPaymentMetaMap: Record<string, GetPaymentMetaResult | undefined> = {}
    // Set up out id maps.
    transferIds.forEach(id => {
      idTransferMap[id] = undefined
      idPaymentMetaMap[id] = undefined
    })

    const transfers = await this.client.lookupTransfers(tbIds)
    transfers.forEach(transfer => {
      const idMoja = Helper.toMojaloopId(transfer.id)
      idTransferMap[idMoja] = transfer
    })

    const metas = await this.metaStore.getPaymentMetas(transferIds)
    metas.forEach(meta => idPaymentMetaMap[meta.id] = meta)

    assert.equal(Object.values(idTransferMap).length, Object.values(idPaymentMetaMap).length)
    const results: Record<string, LookupTransferQueryResponse> = {}
    transferIds.forEach(id => {
      const transfer = idTransferMap[id]
      const paymentMetaResult = idPaymentMetaMap[id]
      assert(paymentMetaResult)

      if (!transfer) {
        results[id] = { type: LookupTransferResultType.NOT_FOUND }
        return
      }

      // If the metadata does not exist, then we must have only recorded the partial in TigerBeetle for
      // idempotency checks
      if (paymentMetaResult.type !== 'SUCCESS') {
        results[id] = {
          type: LookupTransferResultType.FOUND,
          transfer: Helper.hydratePaymentPartial(transfer)
        }
        return
      }

      results[id] = {
        type: LookupTransferResultType.FOUND,
        transfer: Helper.hydratePayment(transfer, paymentMetaResult.paymentMeta, paymentMetaResult.fulfilMeta)
      }
    })

    return results
  }

  public async closeSettlementWindow(cmd: SettlementCloseWindowCommand): Promise<CommandResult<void>> {
    try {
      await this.metaStore.closeSettlementWindow(cmd)
      return Helper.successEmpty()
    } catch (err) {
      return Helper.failure(err)
    }
  }

  public async settlementPrepare(cmd: SettlementPrepareCommand): Promise<CommandResult<{ id: number; }>> {
    assert(cmd)
    assert(cmd.model)
    assert(cmd.now)
    assert(cmd.reason)
    assert(cmd.windowIds)

    if (!cmd.ids) {
      const idsToCreate = 200
      cmd.ids = Array.from({ length: idsToCreate }, (_) => this.deps.helper.id())
    }

    try {
      const resultMeta = await this.metaStore.settlementPrepare({
        now: new Date(),
        reason: cmd.reason,
        windows: cmd.windowIds,
        model: cmd.model
      })
      const settlementId = resultMeta.settlementId
      const windows = resultMeta.windowMetas

      // For each time range + currency, lookup all of the payments that cleared within those 
      //    time frames.
      //    - We MUST use the `fulfiledAt` time in a metaFulfil, which means we do a range query on
      //      the metadata store to get the Payment ids, then we do `lookup_transfers()` on
      //      TigerBeetle in batches of 8000 to get all of the cleared payments.
      //
      //    - Based on the debit and credit accounts, trace that back to the Payer and Payee, and
      //      sum all the debits and all the credits for each pair.
      const settlementLegMetas: Array<SettlementLegMetaCreate> = []
      const allPayments: Array<PaymentFulfilled> = []
      for (const window of windows) {
        const payments = await this.getPaymentsFulfilled(window.openDate, window.closeDate)
        allPayments.push(...payments)
        const currencies = [...new Set(payments.map(payment => payment.currency))].sort()
        const dfsps = [...new Set(payments.flatMap(payment => [payment.payer, payment.payee]))].sort()
        const contextDfsps = await this.metaStore.getContextDfsps(currencies, dfsps)
        const dfspCurrencyMap = Helper.toMapByDfspAndCurrency(contextDfsps.dfspCurrencies)

        currencies.forEach(currency => {
          dfsps.forEach(dfsp => {
            // Exclude from settlement the dfsps who don't have accounts for this
            // currency.
            if (!dfspCurrencyMap[`${dfsp}:${currency}`]) return

            const idStaging = cmd.ids!.shift()
            const debitPendingId = cmd.ids!.shift()
            const creditPendingId = cmd.ids!.shift()
            assert(idStaging, 'Ran out of ids.')
            assert(debitPendingId, 'Ran out of ids.')
            assert(creditPendingId, 'Ran out of ids.')

            settlementLegMetas.push({
              settlementId,
              windowId: window.id,
              currency,
              dfspId: dfsp,
              staging: idStaging,
              debitPendingId,
              creditPendingId
            })
          })
        })
      }

      assert(allPayments.length > 0)
      const createdSettlementLegMetas = await this.metaStore.createSettlementLegMetas(settlementLegMetas)

      // Create TigerBeetle accounts for each leg.
      const currencyConfigMap = await this.metaStore.getCurrencyConfigsMap()
      // TODO: Maybe this should be in the settlementcalculator as well?
      const accounts = this.helper.buildAccountsSettlement(settlementLegMetas, currencyConfigMap)
      const resultsCreateAccounts = await this.client.createAccounts(accounts)
      resultsCreateAccounts.forEach((result, idx) => {
        if (result.status === CreateAccountStatus.created) return

        const statusStr = CreateAccountStatus[result.status]
        throw new Error(`createAccounts, idx: ${idx} unhandled status: ${statusStr}.`)
      })

      const calculator = new SettlementCalculator(
        settlementId,
        allPayments,
        createdSettlementLegMetas,
        windows,
        Object.values(currencyConfigMap)
      )
      const transfers = calculator.run()
      const resultsCreateTransfers = await this.client.createTransfers(transfers)
      resultsCreateTransfers.forEach((result, idx) => {
        if (result.status === CreateTransferStatus.created) return
        if (result.status === CreateTransferStatus.exists) return

        const statusStr = CreateTransferStatus[result.status]
        throw new Error(`Unhandled createTransfers result at idx: ${idx}, status: ${statusStr}.`)
      })

      return {
        type: 'SUCCESS',
        result: { id: settlementId }
      }
    } catch (error: any) {
      return Helper.failure(error)
    }
  }

  public async settlementUpdate(cmd: SettlementUpdateCommand):
    Promise<CommandResult<Settlement>> {
    assert(cmd)
    assert(cmd.id)
    assert(cmd.updates)
    assert(cmd.updates.length > 0)
    cmd.updates.forEach(updateAny => {
      const update = updateAny as SettlementUpdateV2
      assert(update.state, 'Expected update.state to be defined.')
      assert(update.state === 'PS_TRANSFERS_RECORDED',
        `Only 'PS_TRANSFERS_RECORDED' state allowed, found: ${update.state}`
      )
    })
    const updates = cmd.updates as Array<SettlementUpdateV2>

    try {
      const contexts = await this.metaStore.getSettlementContext([cmd.id])
      if (contexts.length === 0) {
        return Helper.failure(new Error(`No settlement found for id: ${cmd.id}.`))
      }
      assert(contexts.length === 1)
      const metaSettlementContext = contexts[0]

      const legs = Helper.toMapBy(metaSettlementContext.legs, leg => leg.staging.toString())
      const dfsps = [... new Set(metaSettlementContext.legs.map(leg => leg.dfspId))].sort()
      const dfspCurrencies = Helper.toMapByDfspAndCurrency(
        await this.metaStore.getDfspCurrenciesAll(dfsps)
      )
      const currencyConfigs = await this.metaStore.getCurrencyConfigsMap()

      // Given the state transition, create a transfers
      const transfers: Array<Transfer> = this.helper.buildTransfersSettlementPrepare(
        cmd.id,
        updates,
        {
          legs,
          dfspCurrencies,
          currencyConfigs,
        }
      )
      const resultsCreateTransfers = await this.client.createTransfers(transfers)
      this.helper.mapResultsSettlementPrepare(resultsCreateTransfers)

      const updated = await this.getSettlement({ id: cmd.id })
      assert(updated.type === 'SUCCESS')
      return updated
    } catch (err) {
      return Helper.failure(err)
    }
  }

  public async settlementCommit(cmd: SettlementCommitCommand): Promise<CommandResult<void>> {
    assert(cmd)
    assert(cmd.id)

    /*
      We can only settle when all of the pending settlement accounts are balanced.

      1.  Close all of the `Settlement_Calculate` accounts for the given settlement.
      2.  Get the balance of the accounts, and ensure they are all net zero.
      3.  Build the linked settlement transfers.
          For each window:

          1. Reopen closed Settlement_Calculate account.
          2. Post the pending settlement Settlement_Record transfer.
          3. For a net_receiver, withdraw atomically. For a net_sender, deposit atomically.
              - we still need to think about this and model it in DRCR!
      */
    try {
      const contexts = await this.metaStore.getSettlementContext([cmd.id])
      if (contexts.length === 0) {
        return Helper.failure(new Error(`No settlement found for id: ${cmd.id}.`))
      }
      assert(contexts.length === 1)
      const metaSettlementContext = contexts[0]

      // Need the net debit caps to process the deposit/withdrawal followups.
      const netDebitCaps = await this.getInternalNetDebitCaps()
      assert(metaSettlementContext.legs.length < 8000)

      const closingTransferIds: Map<bigint, bigint> = new Map()
      const transfersCloseAccounts: Array<Transfer> = metaSettlementContext.legs.map((leg, idx) => {
        const currencyConfig = metaSettlementContext.currencyConfigs[leg.currency]
        const dfspCurrency = metaSettlementContext.dfspCurrencies[`${leg.dfspId}:${leg.currency}`]
        assert(dfspCurrency)

        const flags = idx === metaSettlementContext.legs.length - 1 ?
          TransferFlags.closing_credit | TransferFlags.pending :
          TransferFlags.closing_credit | TransferFlags.pending | TransferFlags.linked

        const idClosingTransfer = id()
        closingTransferIds.set(leg.staging, idClosingTransfer)
        return {
          ...Helper.createTransferTemplate,
          id: idClosingTransfer,
          // TODO: is this really the best account for this?
          // We should add a control account for the dfspCurrency + ledgerOperation.
          debit_account_id: dfspCurrency.unrestricted,
          credit_account_id: leg.staging,
          amount: 0n,
          ledger: currencyConfig.idOperation,
          code: 100,
          flags
        }
      })
      const resultsCloseAccounts = await this.client.createTransfers(transfersCloseAccounts)
      resultsCloseAccounts.forEach((result, idx) => {
        if (result.status === CreateTransferStatus.created) return
        if (result.status === CreateTransferStatus.linked_event_failed) return
        if (result.status === CreateTransferStatus.credit_account_already_closed) return

        const statusStr = CreateTransferStatus[result.status]
        throw new Error(`Unhandled createTransfers failure at idx: ${idx}: ${statusStr}.`)
      })

      // Now it's safe to read the balances of the accounts.
      const stagingAccountIds = [...new Set(metaSettlementContext.legs.map(leg => leg.staging))]
      const resultsLookupAccounts = await this.client.lookupAccounts(stagingAccountIds)
      const fatalErrors: Array<string> = []
      // For each staging account, figure out if we need to withdraw or deposit to bring the balance
      // back to 0.
      const mapStaging: Map<bigint, { amount: bigint, direction: 'WITHDRAW' | 'DEPOSIT' }> = new Map()
      resultsLookupAccounts.forEach(account => {
        // TODO: remove this, we should just exclude the staging account altogether I think.
        if (account.credits_pending === 0n &&
          account.debits_pending === 0n &&
          account.credits_pending === 0n &&
          account.debits_posted === 0n) {
          return
        }

        const availableDebits = account.debits_posted - account.credits_posted - account.credits_pending
        const availableCredits = account.credits_posted - account.debits_posted - account.debits_pending
        const max = availableDebits > availableCredits ? availableDebits : availableCredits
        if (max !== 0n) {
          fatalErrors.push(`accountId: ${account.id}, debits and or credits must be zero ` +
            ` found: availableDebits: ${availableDebits}, availableCredits: ${availableCredits}.`
          )
        }

        // If the settlement staging account has pending debits,  then we _DEPOSIT_ after settling.
        // If the settlement staging account has pending credits, then we _WITHDRAW_ after settling.
        // Why: 
        // The settlement staging account is an Asset. It represents what the dfsps owe the 
        // hub (net debits) or are owed by the hub (net credits) for the given settlement.
        // If the dfsp owes the hub, they need to deposit funds to maintain the same position.
        // If the dfsp is owed by the hub, they need to withdraw funds to maintain the same position.
        if (account.debits_pending > 0n) {
          mapStaging.set(account.id, { amount: account.debits_pending, direction: 'DEPOSIT' })
        } else if (account.credits_pending > 0n) {
          mapStaging.set(account.id, { amount: account.credits_pending, direction: 'WITHDRAW' })
        } else {
          throw new Error(`Account should not have both debits_pending and credits_pending > 0.`)
        }
      })

      if (fatalErrors.length > 0) {
        // This represents a bug in our settlementUpdate() processing logic.
        const errorStr = `Accounts not balanced: [${fatalErrors.join(',')}].`
        const transfersReopen: Array<Transfer> = []
        let idx = 0
        for (const [_, idClosingTransfer] of closingTransferIds) {
          const unlink = idx === closingTransferIds.size - 1
          transfersReopen.push({
            ...Helper.createTransferTemplate,
            id: id(),
            pending_id: idClosingTransfer,
            debit_account_id: 0n,
            credit_account_id: 0n,
            amount: 0n,
            ledger: 0,
            code: 0,
            flags: unlink ? 0 : TransferFlags.linked
          })

          idx++
        }

        const resultCreateTransfersReopen = await this.client.createTransfers(transfersReopen)
        resultCreateTransfersReopen.forEach((result, idx) => {
          if (result.status === CreateTransferStatus.created) return
          if (result.status === CreateTransferStatus.linked_event_failed) return

          const statusStr = CreateTransferStatus[result.status]
          throw new Error(`reopen transfers failed at idx: ${idx} with error: ${statusStr}.`)
        })

        return Helper.failure(new Error(errorStr))
      }

      // Lookup the existing Settlement_Resolve transfers for this settlement.
      const transfersSettlementResolve = await this.client.queryTransfers({
        user_data_128: 0n,
        user_data_64: BigInt(cmd.id),
        user_data_32: 0,
        ledger: 0,
        code: TransferCode.Settlement_Resolve,
        timestamp_min: 0n,
        timestamp_max: 0n,
        limit: 8000,
        flags: QueryFilterFlags.reversed
      })
      assert(transfersSettlementResolve.length <= 8000)

      // Now build the transfers.
      // Need to filter out the legs that are empty.
      const transfersPostPending: Array<Transfer> = metaSettlementContext.legs.flatMap((leg, idx) => {
        const currencyConfig = metaSettlementContext.currencyConfigs[leg.currency]
        const dfspCurrency = metaSettlementContext.dfspCurrencies[`${leg.dfspId}:${leg.currency}`]
        assert(dfspCurrency)

        const transfersDebitSidePending = transfersSettlementResolve.filter(transfer =>
          (transfer.flags & TransferFlags.pending) === TransferFlags.pending
          && transfer.debit_account_id === leg.staging
        )

        // TODO: this won't hold true if the balance is zero.
        // assert(transfersDebitSidePending.length === 1)
        const transfersCreditSidePending = transfersSettlementResolve.filter(transfer =>
          (transfer.flags & TransferFlags.pending) === TransferFlags.pending
          && transfer.credit_account_id === leg.staging
        )
        // assert(transfersCreditSidePending.length === 1)
        const debitSidePending = transfersDebitSidePending[0]
        const creditSidePending = transfersCreditSidePending[0]

        if (!debitSidePending && !creditSidePending) {
          // Balance was already 0. We can just leave the account closed and move on.
          return []
        }

        const idClosingTransfer = closingTransferIds.get(leg.staging)
        assert(idClosingTransfer)

        const actionFollowup = mapStaging.get(leg.staging)
        assert(actionFollowup)

        const netDebitCap = netDebitCaps[`${leg.dfspId}:${leg.currency}`]
        assert(netDebitCap)

        return [
          // Repoen the closed staging account.
          {
            ...Helper.createTransferTemplate,
            id: id(),
            pending_id: idClosingTransfer,
            debit_account_id: 0n,
            credit_account_id: 0n,
            amount: 0n,
            ledger: currencyConfig.idOperation,
            code: 100,
            flags: TransferFlags.void_pending_transfer | TransferFlags.linked
          },
          // Post the pending Settlement_Resolve transfers.
          {
            ...Helper.createTransferTemplate,
            id: id(),
            pending_id: debitSidePending.id,
            debit_account_id: 0n,
            credit_account_id: 0n,
            amount: amount_max,
            ledger: currencyConfig.idOperation,
            code: 0,
            flags: TransferFlags.post_pending_transfer | TransferFlags.linked
          },
          {
            ...Helper.createTransferTemplate,
            id: id(),
            pending_id: creditSidePending.id,
            debit_account_id: 0n,
            credit_account_id: 0n,
            amount: amount_max,
            ledger: currencyConfig.idOperation,
            code: 0,
            flags: TransferFlags.post_pending_transfer | TransferFlags.linked
          },
          // Reclose the staging account now that it's been cleared out.
          {
            ...Helper.createTransferTemplate,
            id: id(),
            // TODO: is this really the best account for this?
            // We should add a control account for the dfspCurrency + ledgerOperation.
            debit_account_id: dfspCurrency.unrestricted,
            credit_account_id: leg.staging,
            amount: 0n,
            ledger: currencyConfig.idOperation,
            code: 100,
            flags: TransferFlags.closing_credit | TransferFlags.pending | TransferFlags.linked
          },
          // Withdraw or Deposit follow up action.
          ...this.helper.buildTransfersSettlementCommitFollowup(
            actionFollowup,
            dfspCurrency,
            currencyConfig,
            netDebitCap
          )
        ]
      })
      // Make sure the last transfer isn't linked.
      transfersPostPending.at(-1)!.flags &= ~TransferFlags.linked

      const resultsCreateTransfersPosting = await this.client.createTransfers(transfersPostPending)
      resultsCreateTransfersPosting.forEach((result, idx) => {
        if (result.status === CreateTransferStatus.created) return
        if (result.status === CreateTransferStatus.linked_event_failed) return

        const statusStr = CreateTransferStatus[result.status]
        throw new Error(`create posting transfers failed at idx: ${idx} with error: ${statusStr}.`)
      })

      return Helper.successEmpty()
    } catch (err: any) {
      return Helper.failure(err)
    }
  }

  public async settlementAbort(cmd: SettlementAbortCommand): Promise<CommandResult<Settlement>> {
    assert(cmd)
    assert(typeof cmd.id === 'number')

    try {
      /**
       * 1. Lookup the settlement based on the id. 
       * 2. Void all of the pending transfers for each SettlementLeg atomically, along with closing
       *    closing the settlement accounts.
       * 3. In the metadata store, unlink the Settlement from the Window somehow. 
       */

      const contexts = await this.metaStore.getSettlementContext([cmd.id])
      if (contexts.length === 0) {
        return Helper.failure(new Error(`No settlement found for id: ${cmd.id}.`))
      }
      assert(contexts.length === 1)
      const context = contexts[0]
      const settlement = await this.getSettlementInternal(context)
      switch (settlement.state) {
        case 'PENDING_SETTLEMENT':
        case 'PS_TRANSFERS_RESERVED':
          break;
        default: {
          const msg = `Settlement ${cmd.id} must be in 'PENDING_SETTLEMENT' or ` +
            `'PS_TRANSFERS_RESERVED' state to abort.`
          return Helper.failure(new Error(msg))
        }
      }

      // Void all of the pending transfers for each SettlementLeg.
      const transfersAbort = this.helper.buildTransferSettlementAbort(context)
      const resultsCreateTransfers = await this.client.createTransfers(transfersAbort)
      resultsCreateTransfers.forEach((result, idx) => {
        if (result.status === CreateTransferStatus.created) return
        if (result.status === CreateTransferStatus.linked_event_failed) return
        if (result.status === CreateTransferStatus.pending_transfer_already_posted) return
        if (result.status === CreateTransferStatus.pending_transfer_already_voided) return

        const statusStr = CreateTransferStatus[result.status]
        throw new Error(`create aborting transfers failed at idx: ${idx} with error: ${statusStr}.`)
      })

      // Now we need to unlink the windows from the settlement.
      // TODO: if this fails, it means we can never actually settle these windows again.
      // We need to make sure we can call settlementAbort() idempotently.
      await this.metaStore.unlinkWindowFromSettlement(cmd.id)

      // Get the updated settlement.
      const updated = await this.getSettlement({ id: cmd.id })
      assert(updated.type === 'SUCCESS')
      return updated
    } catch (err: any) {
      return Helper.failure(err)
    }
  }

  public async getSettlementWindows(query: GetSettlementWindowsQuery):
    Promise<QueryResult<GetSettlementWindowsQueryResponse>> {
    try {
      const windowMetas = await this.metaStore.querySettlementWindows(query)
      const settlementIds = windowMetas.reduce<number[]>((acc, meta) => {
        if (meta.state !== SettlementWindowMetaState.OPEN && meta.settlementId) {
          acc.push(meta.settlementId)
        }
        return acc
      }, [])
      const settlementContexts = await this.metaStore.getSettlementContext(settlementIds)
      const settlements: Record<number, Settlement> = {}
      for (const settlementContext of settlementContexts) {
        const settlement = await this.getSettlementInternal(settlementContext)
        settlements[settlement.id] = settlement
      }

      const windows = windowMetas.map(windowMeta => {
        let stateSettlement: LegacySettlementState | undefined
        if (windowMeta.state === SettlementWindowMetaState.CLOSED && windowMeta.settlementId) {
          const settlement = settlements[windowMeta.settlementId]
          assert(settlement, `Expected settlement to be found for id: ${windowMeta.settlementId}.`)
          stateSettlement = settlement.state
        }
        const stateWindow = this.mergeStateWindowAndSettlement(windowMeta.state, stateSettlement)

        // TODO: get the settlement content.
        // @ts-ignore
        const window: SettlementWindow = {
          settlementWindowId: windowMeta.id,
          state: stateWindow,
          reason: windowMeta.state === SettlementWindowMetaState.OPEN ? '' : windowMeta.reason,
          createdDate: windowMeta.openDate,
          changedDate: new Date(0),
          content: []
        }
        return window
      })

      // Filter for state after the fact, since state is derived.
      if (query.state) {
        return {
          type: 'SUCCESS',
          result: windows.filter(window => window.state === query.state)
        }
      }

      return {
        type: 'SUCCESS',
        result: windows
      }
    } catch (err: any) {
      return Helper.failure(err)
    }
  }

  public async getSettlementWindow(query: GetSettlementWindowQuery):
    Promise<QueryResultWithNotFound<SettlementWindow>> {
    assert(query.id)

    try {
      const windowMetaResult = await this.metaStore.getSettlementWindow(query.id)
      if (windowMetaResult.type === 'FAILURE' || windowMetaResult.type === 'NOT_FOUND') {
        return windowMetaResult
      }
      const windowMeta = windowMetaResult.result

      // If we have a settlement for this window, look it up so we can determine the merged
      // state of this window.
      let stateSettlement: LegacySettlementState | undefined
      if (windowMeta.state === SettlementWindowMetaState.CLOSED && windowMeta.settlementId) {
        const contexts = await this.metaStore.getSettlementContext([query.id])
        assert(contexts.length === 1, `Expected exactly one settlement context for id: ${query.id}.`)
        const settlement = await this.getSettlementInternal(contexts[0])
        stateSettlement = settlement.state
      }
      const stateWindow = this.mergeStateWindowAndSettlement(windowMeta.state, stateSettlement)

      // @ts-ignore
      const window: SettlementWindow = {
        settlementWindowId: windowMeta.id,
        state: stateWindow,
        reason: windowMeta.state === SettlementWindowMetaState.OPEN ? '' : windowMeta.reason,
        createdDate: windowMeta.openDate,
        changedDate: new Date(0),
        content: []
      }

      return {
        type: 'SUCCESS',
        result: window as SettlementWindow
      }
    } catch (error: any) {
      return Helper.failure(error)
    }
  }

  public async getSettlement(query: GetSettlementQuery):
    Promise<QueryResultWithNotFound<Settlement>> {
    assert(query)
    assert(typeof query.id === 'number')

    const contexts = await this.metaStore.getSettlementContext([query.id])
    if (contexts.length === 0) {
      return {
        type: 'NOT_FOUND',
        error: new Error(`No settlement found for id: ${query.id}.`)
      }
    }
    assert(contexts.length === 1)
    const settlement = await this.getSettlementInternal(contexts[0])

    return {
      type: 'SUCCESS',
      result: settlement
    }
  }

  public async getSettlements(query: GetSettlementsQuery): Promise<GetSettlementsQueryResponse> {
    if (query.participantId) {
      logger.warn(`getSettlements query.participantId is ignored.`)
    }

    if (query.accountId) {
      logger.warn(`getSettlements query.accountId is ignored.`)
    }

    // Best way is to get all of the settlement ids for each of the queries, then run 
    // get all of the context. We may need to filter after the fact for things such as
    // status, since status is now derived.
    const queryInternal: QuerySettlementsQuery = {
      currency: query.currency,
      settlementWindowId: query.settlementWindowId,
      fromDateTime: query.fromDateTime,
      toDateTime: query.toDateTime,
      fromSettlementWindowDateTime: query.fromSettlementWindowDateTime,
      toSettlementWindowDateTime: query.toSettlementWindowDateTime,
    }
    const settlementIds = await this.metaStore.querySettlements(queryInternal)
    if (settlementIds.length > 100) {
      return Helper.failure(new Error(`Over 100 settlements found. Refine query and try again.`))
    }
    if (settlementIds.length === 0) {
      return {
        type: 'SUCCESS',
        result: []
      }
    }
    const settlementContexts = await this.metaStore.getSettlementContext(settlementIds)
    let settlements = await Promise.all(settlementContexts.map(context =>
      this.getSettlementInternal(context)
    ))

    // Now we can filter by state.
    if (query.state) {
      settlements = settlements.filter(settlement => settlement.state === query.state)
    }

    return {
      type: 'SUCCESS',
      result: settlements
    }
  }

  /**
   * Combine the settlement window state with the settlement state to get the final window state.
   */
  private mergeStateWindowAndSettlement(
    stateWindow: SettlementWindowMetaState,
    stateSettlement?: LegacySettlementState
  ): SettlementWindowState {
    switch (stateWindow) {
      case SettlementWindowMetaState.OPEN: return stateWindow
      default:
        switch (stateSettlement) {
          case undefined: return stateWindow
          case 'PENDING_SETTLEMENT': return 'PENDING_SETTLEMENT'
          case 'PS_TRANSFERS_RESERVED': return 'PROCESSING'
          case 'SETTLED': return 'SETTLED'
          case 'ABORTED': return 'ABORTED'
          default:
            throw new Error(`Unhandled state combination: stateWindow=${stateWindow}, `
              + `stateSettlement=${stateSettlement}`
            )
        }
    }
  }

  /**
   * Lookup all of the payments that have been succesfully cleared within the date range, based on
   * the fulfilment timestamp.
   */
  private async getPaymentsFulfilled(from: Date, to: Date): Promise<Array<PaymentFulfilled>> {
    const fulfiledPaymentContext = await this.metaStore.lookupFulfiledPayments(from, to)

    const currencies = fulfiledPaymentContext.map(context => context.paymentMeta.currency)
    const dfsps = fulfiledPaymentContext.flatMap(context =>
      [context.paymentMeta.payerId, context.paymentMeta.payeeId]
    )
    const dfspContext = await this.metaStore.getContextDfsps(currencies, dfsps)
    const currencyConfigs = Helper.toMapBy(dfspContext.currencyConfigs, item => item.currency)

    const paymentIds = fulfiledPaymentContext
      .map(context => Helper.fromMojaloopId(context.fulfilMeta.id))
    const transfers = await this.helper.lookupTransfersInBatches(this.client, paymentIds)

    assert(transfers.length === paymentIds.length, 'Missing some TigerBeetle transfers.')

    const payments: Array<PaymentFulfilled> = []
    for (let idx = 0; idx < transfers.length; idx++) {
      const transfer = transfers[idx]
      const { fulfilMeta, paymentMeta } = fulfiledPaymentContext[idx]
      const currencyConfig = currencyConfigs[paymentMeta.currency]
      assert(currencyConfig)
      assert(fulfilMeta.fulfiledAt)


      // TODO: ideally we could do another check on TigerBeetle somewhere to ensure that the
      // original transfer was posted. Maybe we can void_pending again ensure it fails with
      // already voided?

      const payment: Payment = {
        status: 'FULFILLED',
        amount: transfer.amount,
        currency: paymentMeta.currency,
        payer: paymentMeta.payerId,
        payee: paymentMeta.payeeId,
        fulfiledAt: fulfilMeta.fulfiledAt
      }

      payments.push(payment)
    }

    return payments
  }

  private async getSettlementInternal(context: SettlementContext): Promise<Settlement> {
    const id = context.meta.id

    const windows: Array<SettlementWindowV2> = context.windows.map(metaWindow => {
      // For the window to be included in the Settlement, it MUST be closed.
      assert(metaWindow.state === SettlementWindowMetaState.CLOSED)
      const window: SettlementWindowV2 = {
        settlementWindowId: metaWindow.id,
        reason: metaWindow.reason,
        openDate: metaWindow.openDate,
        closeDate: metaWindow.closeDate
      }
      return window
    })

    // Query all Transfers related to the settlement in TigerBeetle from the user_data_64.
    const transfers = await this.client.queryTransfers({
      user_data_128: 0n,
      user_data_64: BigInt(id),
      user_data_32: 0,
      ledger: 0,
      code: 0,
      // TODO: we could be creative with the timestamps here, and filter from
      // the creation of the settlement, by definition there will be no more TigerBeetle transfers
      // before this timestamp related to _this_ settlement.
      timestamp_min: 0n,
      timestamp_max: 0n,
      limit: 8000,
      flags: QueryFilterFlags.reversed
    })

    // TODO: sanity check - repeat settlementIds, (after how many years), maxiumum number
    // of transfers for e.g. 200 DFSPs + multiple currencies etc.
    if (transfers.length === 8000) {
      throw new Error(`Expected 8000 or less transfers for settlementId: ${id} .`)
    }

    const perAccountBalances: Map<bigint, bigint> = new Map()
    context.legs.forEach(leg => perAccountBalances.set(leg.staging, 0n))
    // Calculate the net amounts: Iterate through the each of the Settlement_Record transfers.
    transfers
      .filter(transfer => transfer.code === TransferCode.Settlement_Record)
      .forEach(transfer => {
        const debits = perAccountBalances.get(transfer.debit_account_id)
        assert(debits !== undefined)
        const credits = perAccountBalances.get(transfer.credit_account_id)
        assert(credits !== undefined)
        perAccountBalances.set(transfer.debit_account_id, debits + transfer.amount)
        perAccountBalances.set(transfer.credit_account_id, credits - transfer.amount)
      })

    // Derive the state based on what transfers exist. Iterate through each of the 
    // Settlement_Resolve transfers. Excluding those that have already been posted or voided.
    const transfersPosting = transfers.filter(transfer =>
      transfer.code === TransferCode.Settlement_Resolve &&
      (transfer.flags & TransferFlags.post_pending_transfer) === TransferFlags.post_pending_transfer
    )
    const transfersVoiding = transfers.filter(transfer =>
      transfer.code === TransferCode.Settlement_Resolve &&
      (transfer.flags & TransferFlags.void_pending_transfer) === TransferFlags.post_pending_transfer
    )
    const postedPendingTransferIds: Set<BigInt> = new Set()
    const voidedPendingTransferIds: Set<BigInt> = new Set()
    transfersPosting.forEach(transfer => postedPendingTransferIds.add(transfer.pending_id))
    transfersVoiding.forEach(transfer => voidedPendingTransferIds.add(transfer.pending_id))

    // All of the pending Settlement_Resolve transfers, that aren't already posted or voided.
    const transfersPending = transfers.filter(transfer =>
      (transfer.flags & TransferFlags.pending) === TransferFlags.pending
      && transfer.code === TransferCode.Settlement_Resolve
      && !postedPendingTransferIds.has(transfer.id)
      && !voidedPendingTransferIds.has(transfer.id)
    )

    const pendingAccountIds: Set<BigInt> = new Set()
    transfersPending.forEach(transfer => {
      pendingAccountIds.add(transfer.debit_account_id)
      pendingAccountIds.add(transfer.credit_account_id)
    })

    const sum = perAccountBalances.values().reduce((acc, curr) => acc + curr, 0n)
    assert.equal(sum, 0n, 'Expected sum of all payments in settlement to equal zero.')
    const participantsByDfsp: Record<string, SettlementParticipantV2> = {}
    for (const leg of context.legs) {
      const netSettlementAmountInternal = perAccountBalances.get(leg.staging)
      assert(netSettlementAmountInternal !== undefined)
      // Skip this account, it doesn't have anything to settle.
      if (netSettlementAmountInternal === 0n) {
        continue
      }

      if (!participantsByDfsp[leg.dfspId]) {
        participantsByDfsp[leg.dfspId] = {
          id: 0, // Not used in v2.
          dfspId: leg.dfspId,
          accounts: []
        }
      }

      const currencyConfig = context.currencyConfigs[leg.currency]
      assert(currencyConfig)
      const amount = Helper.toRealAmount(netSettlementAmountInternal, currencyConfig.assetScale)

      let state = 'PENDING_SETTLEMENT'
      if (pendingAccountIds.has(leg.debitPendingId)) {
        // Pending settlement transfers created.
        state = 'PS_TRANSFERS_RESERVED'
      }
      if (postedPendingTransferIds.has(leg.debitPendingId)) {
        state = 'SETTLED'
      }
      if (voidedPendingTransferIds.has(leg.debitPendingId)) {
        // Not sure if we need to expose this?
        state = 'ABORTED'
      }

      participantsByDfsp[leg.dfspId].accounts.push({
        id: leg.staging,   // Id of the staging account in TigerBeetle.
        state,
        reason: '',        // Leave empty.
        netSettlementAmount: {
          amount: amount.toString(),
          currency: leg.currency,
        }
      })
    }
    const participants = Object.values(participantsByDfsp)

    // Compute the settlement's state from the status of the transfers.
    let state: LegacySettlementState = 'PENDING_SETTLEMENT'
    const internalStates = new Set(participants.flatMap(participant => participant.accounts.map(account => account.state)))
    if (internalStates.has('PENDING_SETTLEMENT')) {
      state = 'PENDING_SETTLEMENT'
    } else if (internalStates.has('PS_TRANSFERS_RESERVED')) {
      state = 'PS_TRANSFERS_RESERVED'
    } else if (internalStates.has('SETTLED')) {
      state = 'SETTLED'
    } else if (internalStates.has('ABORTED')) {
      state = 'ABORTED'
    }

    const settlement: Settlement = {
      id: context.meta.id,
      state,
      reason: context.meta.reason,
      createdDate: context.meta.createdDate,
      // TODO: are we going to have this? Maybe it can be the TB timestamp of the last
      // transfer made related to the settlement?
      changedDate: context.meta.createdDate,
      settlementWindows: windows,
      participants
    }
    return settlement
  }

  /**
   * Report on the settlement to show the settlement transfers, and the current status.
   */
  public async debugSettlementReport(id: number): Promise<string> {
    const contexts = await this.metaStore.getSettlementContext([id])
    if (contexts.length === 0) return ''
    assert(contexts.length === 1)

    // Shortcut.
    const context = contexts[0]
    const dfspCurrencies = context.dfspCurrencies

    // Query all Transfers related to the settlement in TigerBeetle from the user_data_64.
    const transfers = await this.client.queryTransfers({
      user_data_128: 0n,
      user_data_64: BigInt(id),
      user_data_32: 0,
      ledger: 0,
      code: 0,
      // TODO: we could be creative with the timestamps here, and filter from
      // the creation of the settlement, by definition there will be no more TigerBeetle transfers
      // before this timestamp related to _this_ settlement.
      timestamp_min: 0n,
      timestamp_max: 0n,
      limit: 8000,
      flags: QueryFilterFlags.none
    })

    if (transfers.length === 8000) {
      throw new Error(`Expected 8000 or less transfers for settlementId: ${id} .`)
    }

    // Build a id => account slug map.
    const accountSlugs: Record<string, string> = {}
    const accountCurrencies: Record<string, string> = {}
    context.legs.forEach(leg => {
      accountSlugs[leg.staging.toString()] = `${leg.currency}:${leg.dfspId}:staging`
      accountCurrencies[leg.staging.toString()] = leg.currency
    })
    // Now the dfspCurrencies.
    Object.values(dfspCurrencies).forEach(dfspCurrency => {
      // We don't need all of the individual accounts here.
      accountSlugs[dfspCurrency.unrestricted.toString()] =
        `${dfspCurrency.currency}:${dfspCurrency.dfspId}:unrestricted`
      accountSlugs[dfspCurrency.reserved.toString()] =
        `${dfspCurrency.currency}:${dfspCurrency.dfspId}:reserved`
      accountSlugs[dfspCurrency.restricted.toString()] =
        `${dfspCurrency.currency}:${dfspCurrency.dfspId}:restricted`
      accountSlugs[dfspCurrency.deposit.toString()] =
        `${dfspCurrency.currency}:${dfspCurrency.dfspId}:deposit`

      accountCurrencies[dfspCurrency.unrestricted.toString()] = dfspCurrency.currency
      accountCurrencies[dfspCurrency.reserved.toString()] = dfspCurrency.currency
      accountCurrencies[dfspCurrency.restricted.toString()] = dfspCurrency.currency
      accountCurrencies[dfspCurrency.deposit.toString()] = dfspCurrency.currency
    })

    const builder: Array<string> = []
    builder.push(`SettlementId=${id}`)
    builder.push(`State=TODO`)
    builder.push(`Transfers=`)
    builder.push(`timestamp\tdebit\t\t\tcredit\t\t\tamount\t\tflags\tcode`)
    let transferOrigin = 0n
    transfers.forEach(transfer => {
      if (transferOrigin === 0n) transferOrigin = transfer.timestamp

      const timestamp = transfer.timestamp - transferOrigin
      const timestampStr = `+` + timestamp.toString().padStart(10)

      const slugDebit = accountSlugs[transfer.debit_account_id.toString()]
      const slugCredit = accountSlugs[transfer.credit_account_id.toString()]
      const currency = accountCurrencies[transfer.debit_account_id.toString()]
      assert(slugDebit)
      assert(slugCredit)
      assert(currency)

      const currencyConfig = context.currencyConfigs[currency]
      const amount = Helper.toRealAmount(transfer.amount, currencyConfig.assetScale)
      let flags = ''
      if ((transfer.flags & TransferFlags.pending) === TransferFlags.pending) flags += 'p'
      const flagsStr = flags.padEnd(5)
      const code = TransferCode[transfer.code]

      builder.push(`${timestampStr}\t${slugDebit}\t${slugCredit}\t${amount.toFixed(2).padStart(10)}\t${flagsStr}\t${code}`)
    })

    builder.push('', `T Accounts=`)

    context.windows.forEach(window => {
      assert(window.state === SettlementWindowMetaState.CLOSED)
      builder.push(`WindowId=${window.id} ${window.openDate.toISOString()} ` +
        `---> ${window.closeDate.toISOString()}`
      )

      const legs = context.legs.filter(leg => leg.windowId === window.id)

      const tAccounts = legs.map(leg => {
        return this.debugTAccountSettlement(leg, transfers, context.currencyConfigs)
      })

      if (tAccounts.length > 0) {
        const emptyCell = tAccounts[0].transfers[0]?.replace(/./g, ' ') ?? '             |            '
        const maxTransfers = Math.max(...tAccounts.map(t => t.transfers.length))

        const nonEmptyRows: Array<number> = []
        for (let i = 0; i < maxTransfers; i++) {
          if (!tAccounts.every(t => !t.transfers[i] || t.transfers[i].trim() === '|')) {
            nonEmptyRows.push(i)
          }
        }

        const paddedTAccounts = tAccounts.map(t => [
          ...t.header,
          ...nonEmptyRows.map(i => t.transfers[i] ?? emptyCell),
          ...t.summary
        ])

        const maxLines = Math.max(...paddedTAccounts.map(lines => lines.length))
        for (let i = 0; i < maxLines; i++) {
          const row = paddedTAccounts.map(lines => lines[i] ?? emptyCell).join('  ')
          builder.push(row)
        }
      }
      builder.push('')
    })

    return builder.join('\n')
  }

  private debugTAccountSettlement(
    leg: SettlementLegMeta,
    transfers: Array<Transfer>,
    currencyConfigs: Record<string, CurrencyConfig>
  ): { header: Array<string>; transfers: Array<string>; summary: Array<string> } {
    const CELL_WIDTH = 12
    const TABLE_WIDTH = CELL_WIDTH * 2 + 1
    const header = [`${`${leg.dfspId} w.r.t. Hub`.padEnd(TABLE_WIDTH)}`, `-`.repeat(TABLE_WIDTH)]
    const transferLines: Array<string> = []
    const currencyConfig = currencyConfigs[leg.currency]
    assert(currencyConfig)
    let netDebits = 0n
    let netCredits = 0n

    transfers.forEach(transfer => {
      // Blank lines for irrelevant transfers.
      if (transfer.debit_account_id !== leg.staging && transfer.credit_account_id !== leg.staging) {
        transferLines.push(` `.repeat(CELL_WIDTH) + `|` + ` `.repeat(CELL_WIDTH))
        return
      }

      const amount = Helper.toRealAmount(transfer.amount, currencyConfig.assetScale)
      const pendingFlag = (transfer.flags & TransferFlags.pending) === TransferFlags.pending ? '(p)' : `   `
      const amountStr = amount.toFixed(2).padStart(CELL_WIDTH - 3) + pendingFlag
      if (transfer.debit_account_id === leg.staging) {
        netDebits = netDebits += transfer.amount
        netCredits = netCredits -= transfer.amount
        transferLines.push(`${amountStr}|` + ` `.repeat(CELL_WIDTH))
      } else {
        netDebits = netDebits -= transfer.amount
        netCredits = netCredits += transfer.amount
        transferLines.push(` `.repeat(CELL_WIDTH) + `|${amountStr}`)
      }
    })

    const summary = [`-`.repeat(TABLE_WIDTH)]
    if (netDebits > 0) {
      const netDebitReal = Helper.toRealAmount(netDebits, currencyConfig.assetScale)
      const netDebitStr = netDebitReal.toFixed(2).padStart(CELL_WIDTH - 3) + `   `
      summary.push(`${netDebitStr}|` + ` `.repeat(CELL_WIDTH))
    } else if (netCredits > 0) {
      const netCreditReal = Helper.toRealAmount(netCredits, currencyConfig.assetScale)
      const netCreditStr = netCreditReal.toFixed(2).padStart(CELL_WIDTH - 3) + `   `
      summary.push(` `.repeat(CELL_WIDTH) + `|${netCreditStr}`)
    } else {
      summary.push(` `.repeat(CELL_WIDTH) + `|` + ` `.repeat(CELL_WIDTH))
    }

    return { header, transfers: transferLines, summary }
  }
}
