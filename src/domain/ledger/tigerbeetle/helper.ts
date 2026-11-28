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

import { failureWithError, QueryResult } from "../../../shared/results"
import { Account, AccountFlags, amount_max, Client, CreateAccountResult, CreateAccountStatus, CreateTransferResult, CreateTransferStatus, id, Transfer, TransferFlags } from "tigerbeetle-node";
import crypto from "crypto";
import assert from "assert";
import { ContextPayments, CurrencyConfig, DfspCurrency, DfspRoot, FulfilMeta, InternalDfspCurrency, NetDebitCap, ParticipantLocation, PaymentMeta, PrepareMeta, SettlementContext, SettlementLegMeta, SettlementLegMetaCreate } from "./meta-store";
import { AccountCode, LedgerAccount, LegacyLedgerAccountNoValue, PayloadFinalizedTransfer, SettlementUpdateV2, TransferCode } from "../shared/types";
import { CreatePaymentDto, PaymentPrepareResult, PaymentPrepareResultTag, PrepareHandlerInput } from "../../../handlers/payment-prepare";
import { CommitPaymentDto, FulfilHandlerInput, PaymentFulfilResult, PaymentFulfilResultTag } from "../../../handlers/payment-fulfil";
import { ApplicationConfig } from "../../../lib/config";
import { Enum } from '@mojaloop/central-services-shared';

const { Action } = Enum.Events.Event

export type TransferFailureResult<T> = CreateTransferResult & {
  type: T
}

export type PrepareInternalStatus = {
  tag: 'FAIL_VALIDATION'
  failureReasons: Array<string>
} | {
  tag: 'MODIFIED',
  context: {}
} | {
  tag: 'DUPLICATE_FINAL_ABORTED'
  context: {
    prepareMeta: PrepareMeta,
    fulfilMeta: FulfilMeta,
  }
} | {
  tag: 'DUPLICATE_FINAL_FULFILED'
  context: {
    prepareMeta: PrepareMeta,
    fulfilMeta: FulfilMeta,
    paymentMeta: PaymentMeta
  }
} | {
  tag: 'DUPLICATE_NON_FINAL'
  context: {}
} | {
  tag: 'FAIL_PAYER_CLOSED'
  context: {}
} | {
  tag: 'FAIL_PAYEE_CLOSED'
  context: {}
} | {
  tag: 'FAIL_ACCOUNT_CLOSED'
  context: {}
} | {
  tag: 'FAIL_LIQUIDITY'
  context: {}
} | {
  tag: 'FAIL_OTHER'
  context: {}
} | {
  tag: 'OK',
  context: {
    payerLocation: ParticipantLocation,
    payeeLocation: ParticipantLocation,
  }
}

export type FulfilInternalStatus = {
  tag: 'FAIL_VALIDATION'
  failureReasons: Array<string>
} | {
  tag: 'PREPARE_NOT_FOUND'
} | {
  tag: 'PREPARE_ALREADY_ABORTED'
} | {
  tag: 'ALREADY_FULFILLED',
  fulfilMeta: FulfilMeta,
} | {
  tag: 'MODIFIED'
} | {
  tag: 'ALREADY_ABORTED',
  fulfilMeta: FulfilMeta,
} | {
  tag: 'PREPARE_EXPIRED'
} | {
  tag: 'INVALID_FULFILMENT'
} | {
  tag: 'PASS_VALIDATION'
} | {
  tag: 'OK',
  fulfilMeta: FulfilMeta
} | {
  tag: 'ABORT_OK',
  fulfilMeta: FulfilMeta
}

export type PrepareFailureType = 'FAIL_LIQUIDITY' | 'PAYER_CLOSED' | 'PAYEE_CLOSED' | 'MODIFIED' |
  'EXISTS' | 'UNKNOWN' | 'ALREADY_FAILED'
export type AbortFailureType = 'ALREADY_ABORTED' | 'ALREADY_FULFILLED' | 'NOT_FOUND' | 'UNKNOWN'
export type FulfilFailureType = 'ALREADY_ABORTED' | 'PAYER_CLOSED' | 'PAYEE_CLOSED' | 'ALREADY_FULFILLED'
  | 'NOT_FOUND' | 'PAYER_ACCOUNT_CLOSED' | 'PAYEE_ACCOUNT_CLOSED' | 'METADATA_CORRUPTED' | 'UNKNOWN'
export type WithdrawPrepareFailureType = 'DFSP_CLOSED' | 'ACCOUNT_CLOSED' | 'TRANSFER_ID_REUSED' | 'INSUFFICIENT_FUNDS' |
  'UNKNOWN'
export type WithdrawCommitFailureType = 'NOT_FOUND' | 'UNKNOWN' | 'ALREADY_COMMITTED' | 'ALREADY_ABORTED' | 'ACCOUNT_CLOSED'
export type WithdrawAbortFailureType = 'NOT_FOUND' | 'UNKNOWN' | 'ALREADY_COMMITTED' | 'ALREADY_ABORTED'
export type DepositFailureType = 'EXISTS' | 'MODIFIED' | 'UNKNOWN' | 'CLOSED'
export type SetNetDebitCapFailureType = 'UNKNOWN'
export type CloseDfspMasterAccountFailureType = 'DEBIT_ACCOUNT_NOT_FOUND' | 'ALREADY_CLOSED' | 'UNKNOWN'
export type EnableDfspAccountFailureType = 'ALREADY_ENABLED' | 'UNKNOWN'
export type DisableDfspAccountFailureType = 'ALREADY_CLOSED' | 'UNKNOWN'
export type SettlementPrepareCreateAccountsFailureType = 'UNKNOWN'

interface InterledgerValidationPass {
  type: 'PASS'
}

interface InterledgerValidationFail {
  type: 'FAIL',
  reason: string
}

export type InterledgerValidationResult = InterledgerValidationPass
  | InterledgerValidationFail


export type ExpireResult = {
  id: string,
  result: 'OK' | 'ALREADY_EXPIRED' | 'ALREADY_FULFILED'
  paymentMeta: PaymentMeta
}

interface Dependencies {
  randomBytes: (length: number) => Buffer,
  config: ApplicationConfig
}

export default class Helper {

  /**
   * How many TigerBeetle transfers for each Prepare.
   */
  public static readonly ampFactorPrepare = 7
  public static readonly ampFactorFulfilCommit = 2
  public static readonly ampFactorFulfilAbort = 10
  public static readonly ampFactorExpire = 2


  constructor(private deps: Dependencies) {
    assert(deps.randomBytes)
    assert(deps.config)
  }

  /**
   * Global account ids that persist across all Ledgers.
   */
  public static accountIds = {
    bookmarkDebit: 1000n,
    bookmarkCredit: 1001n,

    /**
     * Counterparty account for Master Ledger
     * Essentially a /dev/null for Accounts
     */
    devNull: 80000000000n,

    /**
     * A counterparty control account for burning prepares.
     */
    prepareBurn: 80000000001n
  }

  /**
   * Fixed ledger ids.
   */
  public static ledgerIds = {
    globalControl: 9000,
    /**
     * @deprecated
     */
    timeoutHandler: 9001,
  }

  /**
   * @deprecated
   */
  public static transferCodes = {
    unknown: 1,
    timeoutBookmark: 9000,
  }

  public static maxBatchSize = 8189

  public static createAccountTemplate = {
    debits_pending: 0n,
    debits_posted: 0n,
    credits_pending: 0n,
    credits_posted: 0n,
    user_data_128: 0n,
    user_data_64: 0n,
    user_data_32: 0,
    reserved: 0,
    timestamp: 0n,
  }

  public static createTransferTemplate = {
    user_data_128: 0n,
    user_data_64: 0n,
    user_data_32: 0,
    timeout: 0,
    code: 1,
    timestamp: 0n,
    pending_id: 0n,
  }

  /**
   * Hash transfer properties to detect modifications
   * Returns a 32-bit unsigned integer hash for use in user_data
   */
  public static hashPrepare(prepare: CreatePaymentDto): number {
    // Create a deterministic string representation of the transfer
    const transferString = [
      prepare.amount.amount,
      prepare.amount.currency,
      prepare.expiration,
      prepare.payeeFsp,
      prepare.payerFsp,
      prepare.condition,
      prepare.ilpPacket
    ].join('|')

    return Helper.hashString(transferString)
  }

  public static hashFulfil(id: string, payload: CommitPaymentDto): number {
    const joined = [
      id,
      payload.transferState,
      payload.completedTimestamp,
      payload.transferState !== 'ABORTED' ? payload.fulfilment : ''
    ].join('|')

    return Helper.hashString(joined)
  }

  private static hashString(input: string): number {
    // Hash with SHA-256 and take first 32 bits
    const hash = crypto.createHash('sha256').update(input).digest()
    return hash.readUInt32BE(0)
  }

  public static async safeLookupAccounts(client: Client, accountIds: Array<bigint>):
    Promise<QueryResult<Array<Account>>> {
    if (accountIds.length === 0) {
      return {
        type: 'SUCCESS',
        result: []
      }
    }
    const accounts = await client.lookupAccounts(accountIds)
    if (accounts.length !== accountIds.length) {
      return failureWithError(new Error(`account lookup mismatch. Expected: ${accountIds.length}, \
        but instead found: ${accounts.length}`))
    }

    return {
      type: 'SUCCESS',
      result: accounts
    }
  }

  /**
   * Create a random bigint id within Number.MAX_SAFE_INTEGER (53 bits)
   * 
   * TigerBeetle Accounts can be 128 bits, but since the Admin API uses javascript/json numbers
   * to maintain backwards compatibility, we generate our own random accountIds under 
   * Number.MAX_SAFE_INTEGER to be safe.
   */
  public idSmall(): bigint {
    const bytes = this.deps.randomBytes(8)
    const value = bytes.readBigUInt64BE();
    return value & 0x1FFFFFFFFFFFFFn;
  }

  public id(): bigint {
    const bytes = this.deps.randomBytes(8)
    return bytes.readBigUInt64BE();
  }

  /**
   * Generate a set of TigerBeetle ledger ids based on a count for the number of currencies
   * registered.
   * 
   * E.g. if 0 currencies are registered, then we get [100, 101], then [200, 201].
   * 
   * We probably want to come up with a more sophisticated ledger scheme at some point.
   */
  public static generateLedgerIds(currentCount: number): [number, number] {
    const base = (currentCount + 1) * 100
    return [base, base + 1]
  }

  public buildAccountsDfsp(
    dfspCurrency: DfspCurrency,
    currencyLedger: CurrencyConfig,
    masterAccountId: bigint
  ): Array<Account> {
    const ledgerOperation = currencyLedger.idOperation
    const accounts: Array<Account> = [
      // Settlement_Balance
      {
        ...Helper.createAccountTemplate,
        id: currencyLedger.settlementBalance,
        ledger: ledgerOperation,
        code: AccountCode.Settlement_Balance,
        flags: 0,
      },
      // dev/null account
      {
        ...Helper.createAccountTemplate,
        id: Helper.accountIds.devNull,
        ledger: Helper.ledgerIds.globalControl,
        code: AccountCode.Dev_Null,
        flags: 0,
      },
      // Global 
      {
        ...Helper.createAccountTemplate,
        id: Helper.accountIds.prepareBurn,
        ledger: Helper.ledgerIds.globalControl,
        code: AccountCode.Dev_Null,
        flags: 0,
      },
      // Dfsp/Participant account. Keeps track of Dfsp active/not active and creation timestamp
      {
        ...Helper.createAccountTemplate,
        id: masterAccountId,
        ledger: Helper.ledgerIds.globalControl,
        // TODO: rename this code DfspRoot
        code: AccountCode.Dfsp,
        flags: 0,
        // Store the application-side DFSP Creation time on the Root Account.
        user_data_64: BigInt((new Date()).getTime())
      },
      // Deposit
      {
        ...Helper.createAccountTemplate,
        id: dfspCurrency.deposit,
        ledger: ledgerOperation,
        code: AccountCode.Deposit,
        flags: AccountFlags.linked | AccountFlags.credits_must_not_exceed_debits
      },
      // Unrestricted
      {
        ...Helper.createAccountTemplate,
        id: dfspCurrency.unrestricted,
        ledger: ledgerOperation,
        code: AccountCode.Unrestricted,
        flags: AccountFlags.linked | AccountFlags.debits_must_not_exceed_credits,
      },
      // Unrestricted_Lock
      {
        ...Helper.createAccountTemplate,
        id: dfspCurrency.unrestrictedLock,
        ledger: ledgerOperation,
        code: AccountCode.Unrestricted_Lock,
        flags: AccountFlags.linked | AccountFlags.debits_must_not_exceed_credits,
      },
      // Restricted
      {
        ...Helper.createAccountTemplate,
        id: dfspCurrency.restricted,
        ledger: ledgerOperation,
        code: AccountCode.Restricted,
        flags: AccountFlags.linked | AccountFlags.debits_must_not_exceed_credits,
      },
      // Reserved
      {
        ...Helper.createAccountTemplate,
        id: dfspCurrency.reserved,
        ledger: ledgerOperation,
        code: AccountCode.Reserved,
        flags: AccountFlags.linked | AccountFlags.debits_must_not_exceed_credits,
      },
      // Return
      {
        ...Helper.createAccountTemplate,
        id: dfspCurrency.return,
        ledger: ledgerOperation,
        code: AccountCode.Return,
        flags: AccountFlags.linked | AccountFlags.debits_must_not_exceed_credits,
      },
      // Committed_Outgoing
      {
        ...Helper.createAccountTemplate,
        id: dfspCurrency.commitedOutgoing,
        ledger: ledgerOperation,
        code: AccountCode.Committed_Outgoing,
        flags: AccountFlags.debits_must_not_exceed_credits,
      },
      // Clearing_Setup
      {
        ...Helper.createAccountTemplate,
        id: dfspCurrency.clearingSetup,
        ledger: ledgerOperation,
        code: AccountCode.Clearing_Setup,
        flags: 0,
      },
      // Clearing_Limit
      {
        ...Helper.createAccountTemplate,
        id: dfspCurrency.clearingLimit,
        ledger: ledgerOperation,
        code: AccountCode.Clearing_Limit,
        flags: AccountFlags.debits_must_not_exceed_credits,
      },
      // Clearing_Credit
      {
        ...Helper.createAccountTemplate,
        id: dfspCurrency.clearingCredit,
        ledger: ledgerOperation,
        code: AccountCode.Clearing_Credit,
        flags: AccountFlags.debits_must_not_exceed_credits,
      },
      // Control 
      {
        ...Helper.createAccountTemplate,
        id: dfspCurrency.control,
        ledger: currencyLedger.idControl,
        code: AccountCode.Net_Debit_Cap_Control,
        flags: 0,
      },
      // Net Debit Cap
      {
        ...Helper.createAccountTemplate,
        id: dfspCurrency.netDebitCap,
        ledger: currencyLedger.idControl,
        code: AccountCode.Net_Debit_Cap,
        flags: 0,
      },
      // Net Debit Cap Set
      {
        ...Helper.createAccountTemplate,
        id: dfspCurrency.netDebitCapSet,
        ledger: currencyLedger.idOperation,
        code: AccountCode.Net_Debit_Cap_Set,
        flags: 0,
      },
      {
        ...Helper.createAccountTemplate,
        id: dfspCurrency.netDebitCapSetUtil,
        ledger: currencyLedger.idOperation,
        code: AccountCode.Net_Debit_Cap_Set_Util,
        flags: 0,
      },

      // Control accounts.
      ...this.buildAccountsBookmark()
    ]

    return accounts
  }

  public mapCreateAccountResults(
    resultsTigerBeetle: Array<CreateAccountResult>,
    accounts: Array<Account>
  ): void {
    assert(resultsTigerBeetle.length === accounts.length)
    let fatal = false
    const readableErrors: Array<any> = []
    resultsTigerBeetle.forEach((result, idx) => {
      const account = accounts[idx]

      // Ignore these.
      if (result.status === CreateAccountStatus.linked_event_failed) return
      if (result.status === CreateAccountStatus.created) return
      if (result.status === CreateAccountStatus.exists) return

      if (account.code === AccountCode.Unrestricted) {
        // This is fine, the 'different flags' could be closed.
        if (result.status === CreateAccountStatus.exists_with_different_flags) return
      }

      // If the Dfsp Root account was already created, then by definition it exists with a
      // different user_data_64.
      if (account.code === AccountCode.Dfsp) {
        if (result.status === CreateAccountStatus.exists_with_different_user_data_64) return
        // This is fine, the 'different flags' could be closed.
        if (result.status === CreateAccountStatus.exists_with_different_flags) return
      }

      readableErrors.push(CreateAccountStatus[result.status])
      const failedAccount = accounts[idx]
      console.error(`Batch account at ${idx} failed to create: ${CreateAccountStatus[result.status]}.\n`
        + `Failed account: ${Helper.stringify(failedAccount)}.`
      )
      fatal = true
    })

    if (fatal) {
      throw new Error(`mapCreateAccountResults(): ${readableErrors.join(',')}`)
    }
  }

  /**
  * Lazy creation of the devNull account. Used as a counterparty for things such as closing
  * dfsp master accounts.
  */
  public buildAccountDevNull(): Array<Account> {
    return [
      {
        ...Helper.createAccountTemplate,
        id: Helper.accountIds.devNull,
        ledger: Helper.ledgerIds.globalControl,
        code: AccountCode.Dev_Null,
        flags: 0,
      }
    ]
  }

  public buildAccountsSettlement(
    metas: Array<SettlementLegMetaCreate>,
    currencyConfigMap: Record<string, CurrencyConfig>,
  ): Array<Account> {
    const accounts: Array<Account> = []

    metas.forEach(meta => {
      const currencyConfig = currencyConfigMap[meta.currency]
      assert(currencyConfig)

      accounts.push({
        ...Helper.createAccountTemplate,
        id: meta.staging,
        code: AccountCode.Settlement_Calculate,
        ledger: currencyConfig.idOperation,
        flags: 0
      })
    })

    return accounts
  }

  /**
   * Reusable transfer template for setting the net debit cap.
   * This ensures we apply the net debit cap across the Unrestricted and Restricted account, 
   * while also counting the Reserved funds against the net debit cap.
   * 
   * Example DRCR Snippet:
   * 
   * USD DR dfsp_a:ndc_set      CR dfsp_a:ndc_set_util   900
   * USD DR dfsp_a:restricted   CR dfsp_a:unrestricted 10000 balancing_debit
   * USD DR dfsp_a:reserved     CR dfsp_a:ndc_set      10000 balancing_debit,pending ^14
   * USD DR dfsp_a:unrestricted CR dfsp_a:ndc_set      10000 balancing_credit,pending ^15
   * USD DR dfsp_a:unrestricted CR dfsp_a:restricted   10000 balancing_debit
   * USD DR dfsp_a:unrestricted CR dfsp_a:ndc_set          0 void_pending_transfer ^15
   * USD DR dfsp_a:reserved     CR dfsp_a:ndc_set          0 void_pending_transfer ^14
   * USD DR dfsp_a:ndc_set_util CR dfsp_a:ndc_set        900 balancing_debit
   */
  public transferTemplateNDC(
    netDebitCapLockAmount: bigint,
    dfspCurrency: DfspCurrency,
    currencyConfig: CurrencyConfig,
    linkLast: boolean = false
  ): Array<Transfer> {
    const idLockReserved = id()
    const idLockUnrestricted = id()
    return [
      // Set the Net_Debit_Cap_Set account to the NDC Value.
      {
        ...Helper.createTransferTemplate,
        id: id(),
        debit_account_id: dfspCurrency.netDebitCapSet,
        credit_account_id: dfspCurrency.netDebitCapSetUtil,
        amount: netDebitCapLockAmount,
        ledger: currencyConfig.idOperation,
        code: TransferCode.Net_Debit_Cap_Lock,
        flags: TransferFlags.linked
      },
      // Sweep total balance from Restricted to Unrestricted.
      {
        ...Helper.createTransferTemplate,
        id: id(),
        debit_account_id: dfspCurrency.restricted,
        credit_account_id: dfspCurrency.unrestricted,
        amount: amount_max,
        ledger: currencyConfig.idOperation,
        code: TransferCode.Net_Debit_Cap_Sweep_To_Unrestricted,
        flags: TransferFlags.linked | TransferFlags.balancing_debit
      },
      // Reduce the Net_Debit_Cap_Set amount by the reserved amount.
      {
        ...Helper.createTransferTemplate,
        id: idLockReserved,
        debit_account_id: dfspCurrency.reserved,
        credit_account_id: dfspCurrency.netDebitCapSet,
        amount: amount_max,
        ledger: currencyConfig.idOperation,
        code: TransferCode.Net_Debit_Cap_Lock,
        flags: TransferFlags.linked | TransferFlags.pending | TransferFlags.balancing_debit
      },
      // Temporarily lock up the remaining net debit amount after subtracting reserved.
      {
        ...Helper.createTransferTemplate,
        id: idLockUnrestricted,
        debit_account_id: dfspCurrency.unrestricted,
        credit_account_id: dfspCurrency.netDebitCapSet,
        amount: amount_max,
        ledger: currencyConfig.idOperation,
        code: TransferCode.Net_Debit_Cap_Lock,
        flags: TransferFlags.linked
          | TransferFlags.pending
          | TransferFlags.balancing_credit
          | TransferFlags.balancing_debit
      },
      // Sweep remaining funds in Unrestricted to Restricted.
      {
        ...Helper.createTransferTemplate,
        id: id(),
        debit_account_id: dfspCurrency.unrestricted,
        credit_account_id: dfspCurrency.restricted,
        amount: amount_max,
        ledger: currencyConfig.idOperation,
        code: TransferCode.Net_Debit_Cap_Sweep_To_Restricted,
        flags: TransferFlags.linked | TransferFlags.balancing_debit
      },
      // Reset the pending locks.
      {
        ...Helper.createTransferTemplate,
        id: id(),
        pending_id: idLockUnrestricted,
        debit_account_id: 0n,
        credit_account_id: 0n,
        amount: 0n,
        ledger: currencyConfig.idOperation,
        code: TransferCode.Net_Debit_Cap_Lock,
        flags: TransferFlags.linked | TransferFlags.void_pending_transfer
      },
      {
        ...Helper.createTransferTemplate,
        id: id(),
        pending_id: idLockReserved,
        debit_account_id: 0n,
        credit_account_id: 0n,
        amount: 0n,
        ledger: currencyConfig.idOperation,
        code: TransferCode.Net_Debit_Cap_Lock,
        flags: TransferFlags.linked | TransferFlags.void_pending_transfer
      },
      // Reset the Net_Debit_Cap_Set account to zero.
      {
        ...Helper.createTransferTemplate,
        id: id(),
        debit_account_id: dfspCurrency.netDebitCapSetUtil,
        credit_account_id: dfspCurrency.netDebitCapSet,
        amount: netDebitCapLockAmount,
        ledger: currencyConfig.idOperation,
        code: TransferCode.Net_Debit_Cap_Lock,
        flags: linkLast ? (TransferFlags.balancing_debit | TransferFlags.linked) : TransferFlags.balancing_debit
      }
    ]
  }

  public buildTransfersDeposit(
    transferId: string,
    amount: number,
    netDebitCap: NetDebitCap,
    dfspCurrency: DfspCurrency,
    currencyConfig: CurrencyConfig
  ): Array<Transfer> {
    const tranferDeposit = {
      ...Helper.createTransferTemplate,
      id: Helper.fromMojaloopId(transferId),
      debit_account_id: dfspCurrency.deposit,
      credit_account_id: dfspCurrency.unrestricted,
      amount: Helper.toTigerBeetleAmount(amount, currencyConfig.assetScale),
      ledger: currencyConfig.idOperation,
      code: TransferCode.Deposit,
      flags: 0
    }
    if (netDebitCap.type === 'UNLIMITED') {
      return [tranferDeposit]
    }

    tranferDeposit.flags = TransferFlags.linked
    return [
      tranferDeposit,
      ...this.transferTemplateNDC(netDebitCap.amount, dfspCurrency, currencyConfig)
    ]
  }

  public buildTransfersWithdrawPrepare(
    transferId: string,
    amount: number,
    netDebitCap: NetDebitCap,
    dfspCurrency: DfspCurrency,
    dfspRoot: DfspRoot,
    currencyConfig: CurrencyConfig,
  ): Array<Transfer> {
    if (netDebitCap.type === 'UNLIMITED') {
      return [
        // Ensure DFSP is active.
        {
          ...Helper.createTransferTemplate,
          id: id(),
          debit_account_id: Helper.accountIds.devNull,
          credit_account_id: dfspRoot.id,
          amount: 0n,
          ledger: Helper.ledgerIds.globalControl,
          code: 1,
          flags: TransferFlags.linked,
        },
        // Prepare the withdrawal.
        {
          ...Helper.createTransferTemplate,
          id: Helper.fromMojaloopId(transferId),
          debit_account_id: dfspCurrency.unrestricted,
          credit_account_id: dfspCurrency.deposit,
          amount: Helper.toTigerBeetleAmount(amount, currencyConfig.assetScale),
          ledger: currencyConfig.idOperation,
          code: TransferCode.Withdraw,
          flags: TransferFlags.pending
        },
      ]
    }

    return [
      // Ensure DFSP is active.
      {
        ...Helper.createTransferTemplate,
        id: id(),
        debit_account_id: Helper.accountIds.devNull,
        credit_account_id: dfspRoot.id,
        amount: 0n,
        ledger: Helper.ledgerIds.globalControl,
        code: 1,
        flags: TransferFlags.linked,
      },
      // Sweep Restricted funds to Unrestricted.
      {
        ...Helper.createTransferTemplate,
        id: id(),
        debit_account_id: dfspCurrency.restricted,
        credit_account_id: dfspCurrency.unrestricted,
        amount: amount_max,
        ledger: currencyConfig.idOperation,
        code: TransferCode.Net_Debit_Cap_Sweep_To_Unrestricted,
        flags: TransferFlags.linked | TransferFlags.balancing_debit
      },
      // Prepare the withdrawal.
      {
        ...Helper.createTransferTemplate,
        id: Helper.fromMojaloopId(transferId),
        debit_account_id: dfspCurrency.unrestricted,
        credit_account_id: dfspCurrency.deposit,
        amount: Helper.toTigerBeetleAmount(amount, currencyConfig.assetScale),
        ledger: currencyConfig.idOperation,
        code: TransferCode.Withdraw,
        flags: TransferFlags.linked | TransferFlags.pending
      },
      ...this.transferTemplateNDC(netDebitCap.amount, dfspCurrency, currencyConfig)
    ]
  }

  public mapWithdrawPrepareToPrepareResult(
    results: Array<CreateTransferResult>,
    netDebitCap: NetDebitCap,
  ): Array<TransferFailureResult<WithdrawPrepareFailureType>> {
    const fatalErrors: Array<TransferFailureResult<WithdrawPrepareFailureType>> = []
    if (netDebitCap.type === 'UNLIMITED') {
      assert(results.length === 2)
      results.forEach((result, idx) => {
        // Ignore noisy errors
        if (result.status === CreateTransferStatus.linked_event_failed) return
        if (result.status === CreateTransferStatus.created) return

        if (idx === 0) {
          switch (result.status) {
            case CreateTransferStatus.credit_account_already_closed:
              fatalErrors.push({ type: 'DFSP_CLOSED', ...result })
              return
          }
        }

        if (idx === 1) {
          switch (result.status) {
            // Insufficent funds masks the reusal error.
            // And because we ignore the insufficent funds errors, we can't properly pull out the
            // proper response.
            case CreateTransferStatus.exceeds_credits:
              fatalErrors.push({ type: 'INSUFFICIENT_FUNDS', ...result })
              return
            case CreateTransferStatus.debit_account_already_closed:
              fatalErrors.push({ type: 'ACCOUNT_CLOSED', ...result })
              return
            case CreateTransferStatus.exists:
              fatalErrors.push({ type: 'TRANSFER_ID_REUSED', ...result })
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
            case CreateTransferStatus.id_already_failed:
              fatalErrors.push({ type: 'TRANSFER_ID_REUSED', ...result })
              return
          }
        }

        throw new Error(`unhandled transfer error: ${idx}, ${CreateTransferStatus[result.status]}`)
      })

      return fatalErrors
    }

    assert(netDebitCap.type === 'LIMITED')
    results.forEach((result, idx) => {
      assert(results.length === 11)
      // Ignore noisy errors
      if (result.status === CreateTransferStatus.linked_event_failed) return
      if (result.status === CreateTransferStatus.created) return

      if (idx === 0) {
        switch (result.status) {
          case CreateTransferStatus.credit_account_already_closed:
            fatalErrors.push({ type: 'DFSP_CLOSED', ...result })
            return
        }
      }

      if (idx === 1) {
        switch (result.status) {
          case CreateTransferStatus.credit_account_already_closed:
            fatalErrors.push({ type: 'ACCOUNT_CLOSED', ...result })
            return
        }
      }

      if (idx === 2) {
        switch (result.status) {
          // Insufficent funds masks the reusal error.
          // And because we ignore the insufficent funds errors, we can't properly pull out the
          // proper response.
          case CreateTransferStatus.exceeds_credits:
            fatalErrors.push({ type: 'INSUFFICIENT_FUNDS', ...result })
            return
          case CreateTransferStatus.debit_account_already_closed:
            fatalErrors.push({ type: 'ACCOUNT_CLOSED', ...result })
            return
          case CreateTransferStatus.exists:
            fatalErrors.push({ type: 'TRANSFER_ID_REUSED', ...result })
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
          case CreateTransferStatus.id_already_failed:
            fatalErrors.push({ type: 'TRANSFER_ID_REUSED', ...result })
            return
        }
      }

      throw new Error(`unhandled transfer error: ${idx}, ${CreateTransferStatus[result.status]}`)
    })
    return fatalErrors
  }


  public buildTranfersSetNetDebitCap(
    dfspCurrency: DfspCurrency,
    currencyConfig: CurrencyConfig,
    amountNetDebitCap: bigint,
    netDebitCapType: 'LIMITED' | 'UNLIMITED',
    alarmPercentage: number,
  ): Array<Transfer> {
    const idLockTransfer = id()
    const transfers: Array<Transfer> = [
      // TODO: add in the 
      // CTL DR dfsp_a:netDebitCap  CR dfsp_a:control          10000 balancing_debit
      // to reset the amount of netDebitCap

      // NDC is encoded on the latest Transfer to the net debit cap control account.
      {
        ...Helper.createTransferTemplate,
        id: id(),
        debit_account_id: dfspCurrency.control,
        credit_account_id: dfspCurrency.netDebitCap,
        amount: amountNetDebitCap,
        ledger: currencyConfig.idControl,
        user_data_64: BigInt(alarmPercentage),
        user_data_32: netDebitCapType === 'LIMITED' ? 1 : 0,
        code: TransferCode.Set_Net_Debit_Cap,
        flags: TransferFlags.linked
      },
      ...this.transferTemplateNDC(
        netDebitCapType === 'LIMITED' ? amountNetDebitCap : amount_max,
        dfspCurrency,
        currencyConfig
      )
    ]

    return transfers
  }

  /**
   * Given a list of validated prepares, return a list of TigerBeetle transfers to be created.
   */
  public buildTransfersPrepare(
    prepares: Array<PrepareHandlerInput>,
    context: ContextPayments,
    hashes: Array<number>
  ): Array<Transfer> {
    assert(prepares.length === hashes.length)
    const physicalTransfers = prepares.length * Helper.ampFactorPrepare
    assert(physicalTransfers <= Helper.maxBatchSize,
      `buildPrepareTransfersOk() called with: ${prepares.length} prepares === ${physicalTransfers} `
      + `physical transfers. This exceeds the max batch size of ${Helper.maxBatchSize}.`
    )

    const currencyLedgersMap = Helper.toMapBy(context.currencyConfigs, item => item.currency)
    const dfspRootsMap = Helper.toMapBy(
      context.dfspRoots, item => item.dfspId
    )
    const dfspCurrenciesMap = Helper.toMapBy(
      context.dfspCurrencies,
      item => `${item.dfspId}:${item.currency}`
    )

    const transfers: Array<Transfer> = []
    prepares.forEach((prepare, idx) => {
      // Shortcut.
      const amountStr = prepare.payload.amount.amount
      const currency = prepare.payload.amount.currency
      const rootAccountPayer = dfspRootsMap[prepare.payload.payerFsp]
      assert(rootAccountPayer)
      const rootAccountPayee = dfspRootsMap[prepare.payload.payeeFsp]
      assert(rootAccountPayee)
      const dfspCurrencyPayer = dfspCurrenciesMap[prepare.payload.payerFsp + ':' + currency]
      assert(dfspCurrencyPayer)
      const dfspCurrencyPayee = dfspCurrenciesMap[prepare.payload.payeeFsp + ':' + currency]
      assert(dfspCurrencyPayee)

      // TODO: come back to this - we need to ensure increasing ids.
      const prepareId = Helper.fromMojaloopId(prepare.transferId)
      const ledger = currencyLedgersMap[currency]
      assert(ledger)
      const assetScale = ledger.assetScale
      const amountTigerBeetle = Helper.fromMojaloopAmount(amountStr, assetScale)

      /**
       * In future versions of the FSPIOP API, expiration will be defined in relative seconds,
       * instead of absolute timestamps. That will make the below timeout calculations less error
       * prone.
       */
      // TODO: validate these before this step.
      const expirationMs = Date.parse(prepare.payload.expiration)
      if (isNaN(expirationMs)) {
        throw new Error(`invalid transfer expiration`)
      }

      // Hash key properties of the transfer for idempotency/modification detection
      const transferHash = hashes[idx]
      assert(transferHash)

      // DRCR Example Snippet:
      // GLB DR dfsp_a:root           CR dfsp_b:root             45 pending ^3
      // USD DR dfsp_a:clearingSetup  CR dfsp_a:clearingLimit    45
      // USD DR dfsp_a:clearingCredit CR dfsp_a:clearingSetup    45 balancing_debit
      // USD DR dfsp_a:unrestricted   CR dfsp_a:clearingSetup    45 balancing_debit
      // USD DR dfsp_a:clearingSetup  CR dfsp_a:reserved         45
      // USD DR dfsp_a:clearingLimit  CR dfsp_a:clearingSetup 10000 balancing_credit

      const transfersPrepare = [
        // 1. Ensure both Participants are active.
        {
          ...Helper.createTransferTemplate,
          id: prepareId,
          debit_account_id: rootAccountPayer.id,
          credit_account_id: rootAccountPayee.id,
          amount: amountTigerBeetle,
          user_data_128: prepareId,
          user_data_64: BigInt(expirationMs),
          user_data_32: transferHash,
          ledger: Helper.ledgerIds.globalControl,
          code: TransferCode.Clearing_Active_Check,
          flags: TransferFlags.linked | TransferFlags.pending,
        },
        // 2. Ensure both Participant's currency accounts are active
        {
          ...Helper.createTransferTemplate,
          id: id(),
          debit_account_id: dfspCurrencyPayer.unrestricted,
          credit_account_id: dfspCurrencyPayee.unrestricted,
          amount: 0n,
          user_data_128: prepareId,
          ledger: ledger.idOperation,
          code: TransferCode.Clearing_Active_Check,
          flags: TransferFlags.linked,
        },
        // Note: This is the Multi-Debit, single Credit pattern from TigerBeetle.
        // https://docs.tigerbeetle.com/coding/recipes/multi-debit-credit-transfers/#multiple-debits-single-credit-balancing-debits
        // 3. Setup the limit account for this payment.
        {
          ...Helper.createTransferTemplate,
          id: id(),
          debit_account_id: dfspCurrencyPayer.clearingSetup,
          credit_account_id: dfspCurrencyPayer.clearingLimit,
          amount: amountTigerBeetle,
          user_data_128: prepareId,
          ledger: ledger.idOperation,
          code: 1,
          flags: TransferFlags.linked
        },
        // 4. Reserve funds for Participant A from Clearing Credit.
        {
          ...Helper.createTransferTemplate,
          id: id(),
          debit_account_id: dfspCurrencyPayer.clearingCredit,
          credit_account_id: dfspCurrencyPayer.clearingSetup,
          amount: amountTigerBeetle,
          user_data_128: prepareId,
          ledger: ledger.idOperation,
          code: TransferCode.Clearing_Reserve,
          flags: TransferFlags.linked | TransferFlags.balancing_debit
        },
        // 5. Reserve funds for Participant A from Unrestricted.
        {
          ...Helper.createTransferTemplate,
          id: id(),
          debit_account_id: dfspCurrencyPayer.unrestricted,
          credit_account_id: dfspCurrencyPayer.clearingSetup,
          amount: amountTigerBeetle,
          user_data_128: prepareId,
          ledger: ledger.idOperation,
          code: TransferCode.Clearing_Reserve,
          flags: TransferFlags.linked | TransferFlags.balancing_debit
        },
        // 6. The money movement.
        {
          ...Helper.createTransferTemplate,
          id: prepareId + 3n,
          debit_account_id: dfspCurrencyPayer.clearingSetup,
          credit_account_id: dfspCurrencyPayer.reserved,
          amount: amountTigerBeetle,
          user_data_128: prepareId,
          ledger: ledger.idOperation,
          code: TransferCode.Clearing_Reserve,
          flags: TransferFlags.linked
        },
        // 7. Close the loop, resetting clearingSetup.
        {
          ...Helper.createTransferTemplate,
          id: id(),
          debit_account_id: dfspCurrencyPayer.clearingLimit,
          credit_account_id: dfspCurrencyPayer.clearingSetup,
          amount: amount_max,
          user_data_128: prepareId,
          ledger: ledger.idOperation,
          code: 1,
          flags: TransferFlags.balancing_credit
        },
      ]

      // Enable me for greatness!
      // console.log(Helper.formatTransfersAsDRCR(transfersPrepare, [dfspCurrencyPayer], [rootAccountPayer], ledger))
      transfers.push(...transfersPrepare)
    })

    return transfers
  }

  /**
  * Map from a PrepareInternalStatus -> PaymentPrepareResult.
  */
  public mapPrepareInternalToPrepareResult2(
    prepare: PrepareHandlerInput,
    status: PrepareInternalStatus
  ): PaymentPrepareResult {
    switch (status.tag) {
      case "OK": {
        return {
          tag: PaymentPrepareResultTag.OK,
          input: prepare
        }
      }
      case "FAIL_VALIDATION": {
        return {
          tag: PaymentPrepareResultTag.FAIL_VALIDATION,
          failureReasons: status.failureReasons,
          input: prepare,
        }
      }
      case "MODIFIED": {
        return {
          tag: PaymentPrepareResultTag.MODIFIED,
          input: prepare,
        }
      }
      case "DUPLICATE_FINAL_ABORTED": {
        // Payment was either aborted at prepareMeta.abortedAt or fulfilMeta.abortedAt.
        const abortedAt = status.context.prepareMeta.abortedAt || status.context.fulfilMeta.abortedAt
        assert(abortedAt, 'Expected either prepareMeta.abortedAt or fulfilMeta.abortedAt.')
        return {
          tag: PaymentPrepareResultTag.DUPLICATE_FINAL,
          context: {
            id: status.context.prepareMeta.id,
            abortedAt
          },
          input: prepare,
        }
      }
      case "DUPLICATE_FINAL_FULFILED": {
        const fulfiledAt = status.context.fulfilMeta.fulfiledAt
        const fulfilment = status.context.fulfilMeta.fulfilment
        assert(fulfiledAt)
        assert(fulfilment)
        return {
          tag: PaymentPrepareResultTag.DUPLICATE_FINAL,
          context: {
            id: status.context.prepareMeta.id,
            fulfiledAt,
            fulfilment,
          },
          input: prepare,
        }
      }
      case "DUPLICATE_NON_FINAL": {
        return {
          tag: PaymentPrepareResultTag.DUPLICATE_NON_FINAL,
          input: prepare,
        }
      }
      case "FAIL_PAYER_CLOSED": {
        // Backwards compatibility. LedgerSql doesn't keep the closed account validation around.
        return {
          tag: PaymentPrepareResultTag.FAIL_VALIDATION,
          failureReasons: [`dfsp ${prepare.payload.payerFsp} closed`],
          input: prepare,
        }
      }
      case "FAIL_PAYEE_CLOSED": {
        // Backwards compatibility. LedgerSql doesn't keep the closed account validation around.
        return {
          tag: PaymentPrepareResultTag.FAIL_VALIDATION,
          failureReasons: [`dfsp ${prepare.payload.payeeFsp} closed`],
          input: prepare,
        }
      }
      case "FAIL_ACCOUNT_CLOSED": {
        // Backwards compatibility. LedgerSql doesn't keep the closed account validation around.
        return {
          tag: PaymentPrepareResultTag.FAIL_VALIDATION,
          failureReasons: ['account closed'],
          input: prepare,
        }
      }
      case "FAIL_LIQUIDITY": {
        return {
          tag: PaymentPrepareResultTag.FAIL_LIQUIDITY,
          input: prepare,
        }
      }
      case "FAIL_OTHER": {
        return {
          tag: PaymentPrepareResultTag.FAIL_OTHER,
          input: prepare,
        }
      }
    }
  }

  public mapResultsPrepare(
    results: Array<CreateTransferResult>,
  ): Array<PrepareInternalStatus> {
    const preparesCount = results.length / Helper.ampFactorPrepare
    // Initialize all statuses as OK
    const statuses: Array<PrepareInternalStatus> = Array.from(
      { length: preparesCount },
      // TODO: this is not ideal, we don't really need to keep this context around. 
      // Or generate it here.
      () => ({ tag: 'OK', context: { payerLocation: 'LOCAL', payeeLocation: 'LOCAL' } })
    )

    results.forEach((result, idxAllTransfers) => {
      if (result.status === CreateTransferStatus.created) return

      const idxPrepare = Math.floor(idxAllTransfers / Helper.ampFactorPrepare)
      const idxTransfer = idxAllTransfers % Helper.ampFactorPrepare

      // Ignore noisy errors
      if (result.status === CreateTransferStatus.linked_event_failed) return

      if (idxTransfer === 0) {
        switch (result.status) {
          case CreateTransferStatus.exists:
            statuses[idxPrepare] = { tag: 'DUPLICATE_NON_FINAL', context: {} }
            return
          case CreateTransferStatus.exists_with_different_amount:
          case CreateTransferStatus.exists_with_different_debit_account_id:
          case CreateTransferStatus.exists_with_different_credit_account_id:
          case CreateTransferStatus.exists_with_different_user_data_64:
          case CreateTransferStatus.exists_with_different_user_data_32:
          case CreateTransferStatus.id_already_failed:
            statuses[idxPrepare] = { tag: 'MODIFIED', context: {} }
            return
          case CreateTransferStatus.debit_account_already_closed:
            statuses[idxPrepare] = { tag: 'FAIL_PAYER_CLOSED', context: {} }
            return
          case CreateTransferStatus.credit_account_already_closed:
            statuses[idxPrepare] = { tag: 'FAIL_PAYEE_CLOSED', context: {} }
            return
        }
      }

      if (idxTransfer === 1) {
        switch (result.status) {
          case CreateTransferStatus.debit_account_already_closed:
          case CreateTransferStatus.credit_account_already_closed:
            statuses[idxPrepare] = { tag: 'FAIL_ACCOUNT_CLOSED', context: {} }
            return
        }
      }

      if (idxTransfer === 4) {
        switch (result.status) {
          case CreateTransferStatus.debit_account_already_closed:
            statuses[idxPrepare] = { tag: 'FAIL_ACCOUNT_CLOSED', context: {} }
            return
        }
      }

      if (idxTransfer === 6) {
        switch (result.status) {
          case CreateTransferStatus.exceeds_credits:
            statuses[idxPrepare] = { tag: 'FAIL_LIQUIDITY', context: {} }
            return
        }
      }

      const msg = `mapResultsPrepare: unhandled transfer result at idx ${idxAllTransfers}: ${CreateTransferStatus[result.status]}`
      throw new Error(msg)
    })

    return statuses
  }

  /**
   * Build the TigerBeetle Transfers for the fulfil inputs.
   * Note that this is using the existing accounting model, which gives the payee dfsp clearing
   * credit above their net debit cap. 
   * 
   * In future implementations we would use the transfers in `transferTemplateNDC()` to sweep any
   * extra amounts over the net debit cap into the Payee's unrestricted account.
   */
  public buildTransfersFulfil(
    fulfils: Array<FulfilHandlerInput>,
    context: ContextPayments,
    netDebitCaps: Array<NetDebitCap>,
    hashes: Array<number>
  ): Array<Transfer> {

    const dfspCurrencies = Helper.toMapBy(context.dfspCurrencies, item => `${item.dfspId}:${item.currency}`)
    const currencyConfigs = Helper.toMapBy(context.currencyConfigs, item => item.currency)
    const netDebitCapMap = Helper.toMapBy(netDebitCaps, item => `${item.dfspId}:${item.currency}`)

    const transfers: Array<Transfer> = []
    for (let idx = 0; idx < fulfils.length; idx++) {
      const fulfil = fulfils[idx]
      const paymentMeta = context.paymentMetas[fulfil.transferId]
      const hash = hashes[idx]

      assert(fulfil)
      assert(paymentMeta)
      assert(hash)

      const currencyConfig = currencyConfigs[paymentMeta.currency]
      assert(currencyConfig, `No currencyConfig found for paymentMeta.currency: ${paymentMeta.currency}.`)

      const amountTigerBeetle = Helper.fromMojaloopAmount(paymentMeta.amount, currencyConfig.assetScale)
      const prepareId = Helper.fromMojaloopId(fulfil.transferId)
      const dfspCurrencyPayer = dfspCurrencies[`${paymentMeta.payerId}:${paymentMeta.currency}`]
      assert(dfspCurrencyPayer, `dfspCurrency not found for payerId: ${paymentMeta.payerId} and currency: ${paymentMeta.currency}.`)
      const dfspCurrencyPayee = dfspCurrencies[`${paymentMeta.payeeId}:${paymentMeta.currency}`]
      assert(dfspCurrencyPayee, `dfspCurrency not found for payeeId: ${paymentMeta.payeeId} and currency: ${paymentMeta.currency}.`)

      const netDebitCapPayer = netDebitCapMap[`${paymentMeta.payerId}:${paymentMeta.currency}`]
      assert(netDebitCapPayer, `net debit cap not found for payerId: ${paymentMeta.payerId} and currency: ${paymentMeta.currency}.`)
      const netDebitCapPayee = netDebitCapMap[`${paymentMeta.payeeId}:${paymentMeta.currency}`]
      assert(netDebitCapPayee, `net debit cap not found for payeeId: ${paymentMeta.payeeId} and currency: ${paymentMeta.currency}.`)

      if (fulfil.action === Action.ABORT) {
        // DRCR Example Snippet:
        // GLB DR dfsp_a:root     CR dfsp_b:root           45 void_pending_transfer ^1
        // USD DR dfsp_a:reserved CR dfsp_a:unrestricted   45
        transfers.push(
          // 1. Abort the logical payment.
          {
            ...Helper.createTransferTemplate,
            id: id(),
            pending_id: prepareId,
            debit_account_id: 0n,
            credit_account_id: 0n,
            user_data_128: prepareId,
            amount: 0n,
            ledger: 0,
            code: 0,
            flags: TransferFlags.linked | TransferFlags.void_pending_transfer,
          },
          // 2. Move funds back to unrestricted.
          {
            ...Helper.createTransferTemplate,
            id: id(),
            debit_account_id: dfspCurrencyPayer.reserved,
            credit_account_id: dfspCurrencyPayer.unrestricted,
            amount: amountTigerBeetle,
            user_data_128: prepareId,
            user_data_32: hash,
            ledger: currencyConfig.idOperation,
            code: TransferCode.Clearing_Credit,
            flags: 0
          },
          // 3. Run the NDC template.
          ...this.transferTemplateNDC(
            netDebitCapPayer.type === 'LIMITED' ? netDebitCapPayer.amount : amount_max,
            dfspCurrencyPayer,
            currencyConfig
          )
        )
        continue
      }

      // DRCR Example Snippet:
      // GLB DR dfsp_a:root     CR dfsp_b:root           45 post_pending_transfer ^1
      // USD DR dfsp_a:reserved CR dfsp_b:clearingCredit 45
      transfers.push(
        // 1. Complete the logical payment.
        {
          ...Helper.createTransferTemplate,
          id: id(),
          pending_id: prepareId,
          debit_account_id: 0n,
          credit_account_id: 0n,
          user_data_128: prepareId,
          amount: amountTigerBeetle,
          ledger: 0,
          code: 0,
          flags: TransferFlags.linked | TransferFlags.post_pending_transfer,
        },
        // 2. Make credit available for transfers.
        {
          ...Helper.createTransferTemplate,
          id: id(),
          debit_account_id: dfspCurrencyPayer.reserved,
          credit_account_id: dfspCurrencyPayee.unrestricted,
          amount: amountTigerBeetle,
          user_data_128: prepareId,
          user_data_32: hash,
          ledger: currencyConfig.idOperation,
          code: TransferCode.Clearing_Credit,
          flags: 0
        },
        // TODO: do we need to run the NDC template now? 
        // I'm not sure how ledger-sql treats the limit/position for a net reciever DFSP.
      )
    }
    return transfers
  }

  public mapResultsFulfil(
    results: Array<CreateTransferResult>,
    fulfils: Array<FulfilHandlerInput>,
    fulfilMetas: Array<FulfilMeta>
  ): Array<FulfilInternalStatus> {
    const statuses: Array<FulfilInternalStatus> = []

    let idxResult = 0
    // TODO: LD see if we can simplify this!
    outer: for (let idxFulfil = 0; idxFulfil < fulfils.length; idxFulfil++) {
      const fulfil = fulfils[idxFulfil]
      const fulfilMeta = fulfilMetas[idxFulfil]
      assert(fulfil)

      const ampFactor = fulfil.action === Action.ABORT
        ? Helper.ampFactorFulfilAbort
        : Helper.ampFactorFulfilCommit

      for (let idx = 0; idx < ampFactor; idx++) {
        idxResult += 1
        const result = results[idx]
        assert(result)

        if (result.status === CreateTransferStatus.created) continue
        if (result.status === CreateTransferStatus.linked_event_failed) continue

        // Map TigerBeetle errors to FulfilInternalStatus
        // The first transfer in each batch is the post/void pending transfer
        if (idx === 0) {
          switch (result.status) {
            case CreateTransferStatus.pending_transfer_already_posted: {
              // There is a small chance we had racing fulfils.
              statuses.push({
                tag: 'ALREADY_FULFILLED',
                fulfilMeta,
              })
              continue outer
            }
            case CreateTransferStatus.pending_transfer_already_voided: {
              // TODO(LD): come back to this one
              if (!fulfilMeta.abortedAt) {
                console.log(`TB says transfer already aborted, but no fulfilMeta.abortedAt for ${fulfilMeta.id}.`)
                fulfilMeta.abortedAt = new Date()
              }
              statuses.push({ tag: 'ALREADY_ABORTED', fulfilMeta })
              continue outer
            }
            case CreateTransferStatus.debit_account_already_closed:
              statuses.push({
                tag: 'FAIL_VALIDATION',
                failureReasons: ['Payer account closed.']
              })
              continue outer
            case CreateTransferStatus.credit_account_already_closed:
              statuses.push({
                tag: 'FAIL_VALIDATION',
                failureReasons: ['Payee account closed.']
              })
              continue outer
            case CreateTransferStatus.pending_transfer_not_found:
              statuses.push({
                tag: 'FAIL_VALIDATION',
                failureReasons: ['Pending transfer not found']
              })
              continue outer
          }
        }

        if (idx === 1) {
          switch (result.status) {
            case CreateTransferStatus.credit_account_already_closed:
              statuses.push({
                tag: 'FAIL_VALIDATION',
                failureReasons: ['Payee account closed.']
              })
              continue outer
          }
        }

        // Hmm we will never be able to get exists_with_different_user_data_32, since it will be
        // masked by pending_transfer_already_posted or pending_transfer_already_voided.
        throw new Error(`Unhandled error at: ${idx}: ${CreateTransferStatus[result.status]}`)
      }

      const fulfilMetaNew = { ...fulfilMeta }
      let now = new Date()

      if (fulfil.payload.transferState === 'COMMITTED') {
        // TODO: there is a bug here. We use the fulfiledAt to determine which payments we end up
        // settling, but by using completedTimestamp, the payee clock could drift backwards, beyond
        // where we have settled previously, and then always skipped when we call
        // getPaymentsFulfilled() in Ledger-TigerBeetle.
        // A better approach would be to store `fulfilledAtTigerBeetle` AND `fulfiledAtHub` AND
        // `fulfilledAtPayee`, so we can piece these different bits of information out later.

        // If the payload.transferState was 'COMMITTED', we use the payee's 'completedTimestamp'
        // as the fulfiledAt, otherwise we use the application's now.
        now = new Date(fulfil.payload.completedTimestamp)
      }

      if (fulfil.payload.transferState === 'ABORTED') {
        fulfilMetaNew.abortedAt = now
        statuses.push({ tag: 'ABORT_OK', fulfilMeta: fulfilMetaNew })
        continue
      }
      fulfilMetaNew.fulfiledAt = now
      fulfilMetaNew.fulfilment = fulfil.payload.fulfilment
      statuses.push({
        tag: 'OK', fulfilMeta: fulfilMetaNew
      })
    }

    assert(
      statuses.length === fulfils.length,
      `Expected status count: ${statuses.length} to match fulfil count: ${fulfils.length}`
    )
    return statuses
  }

  /**
   * Map a FulfilInternalStatus to a PaymentFulfilResult.
   *
   * This is the final step in converting TigerBeetle results to the handler response format.
   */
  public mapFulfilInternalToFulfilResult(
    fulfil: FulfilHandlerInput,
    status: FulfilInternalStatus
  ): PaymentFulfilResult {
    switch (status.tag) {
      case 'PASS_VALIDATION': {
        throw new Error(`Internal status only: ${status.tag}.`)
      }
      case 'OK': {
        // Was fulfiled.
        assert(status.fulfilMeta.fulfiledAt)
        assert(status.fulfilMeta.fulfilment)
        return {
          tag: PaymentFulfilResultTag.OK,
          context: {
            id: status.fulfilMeta.id,
            fulfilment: status.fulfilMeta.fulfilment,
            fulfiledAt: status.fulfilMeta.fulfiledAt,
          },
          input: fulfil,
        }
      }
      case 'ABORT_OK': {
        // Was aborted.
        assert(status.fulfilMeta.abortedAt)

        return {
          tag: PaymentFulfilResultTag.ABORT_OK,
          context: {
            id: status.fulfilMeta.id,
            abortedAt: status.fulfilMeta.abortedAt
          },
          input: fulfil
        }
      }
      case 'PREPARE_NOT_FOUND':
      case 'PREPARE_ALREADY_ABORTED':
        return {
          tag: PaymentFulfilResultTag.FAIL_VALIDATION,
          failureReasons: ['Invalid or missing prepare.'],
          input: fulfil
        }
      case 'PREPARE_EXPIRED': {
        return {
          tag: PaymentFulfilResultTag.EXPIRED,
          input: fulfil,
        }
      }
      case 'ALREADY_FULFILLED': {
        assert(status.fulfilMeta.fulfiledAt)
        assert(status.fulfilMeta.fulfilment)

        return {
          tag: PaymentFulfilResultTag.DUPLICATE_FINAL,
          context: {
            id: status.fulfilMeta.id,
            fulfilment: status.fulfilMeta.fulfilment,
            fulfiledAt: status.fulfilMeta.fulfiledAt
          },
          input: fulfil,
        }
      }
      case 'ALREADY_ABORTED':
        assert(status.fulfilMeta.abortedAt)

        return {
          tag: PaymentFulfilResultTag.DUPLICATE_FINAL,
          context: {
            id: status.fulfilMeta.id,
            abortedAt: status.fulfilMeta.abortedAt
          },
          input: fulfil,
        }
      case 'INVALID_FULFILMENT': {
        return {
          tag: PaymentFulfilResultTag.INVALID_FULFILMENT,
          input: fulfil
        }
      }
      case 'MODIFIED': {
        return {
          tag: PaymentFulfilResultTag.MODIFIED,
          input: fulfil
        }
      }
      case 'FAIL_VALIDATION': {
        return {
          tag: PaymentFulfilResultTag.FAIL_VALIDATION,
          failureReasons: status.failureReasons,
          input: fulfil
        }
      }
      default: {
        // Exhaustive check.
        const _exhaustive: never = status
        throw new Error(`Unhandled FulfilInternalStatus tag: ${(_exhaustive as FulfilInternalStatus).tag}`)
      }
    }
  }

  /**
   * Control accounts for recording the sweep bookmark transfers.
   */
  public buildAccountsBookmark(): Array<Account> {
    return [
      {
        ...Helper.createAccountTemplate,
        id: Helper.accountIds.bookmarkDebit,
        ledger: Helper.ledgerIds.globalControl,
        code: AccountCode.Bookmark_Debit,
        flags: AccountFlags.linked
      },
      {
        ...Helper.createAccountTemplate,
        id: Helper.accountIds.bookmarkCredit,
        ledger: Helper.ledgerIds.globalControl,
        code: AccountCode.Bookmark_Credit,
        flags: 0
      }
    ]
  }

  public buildTransfersTimeoutBookmark(when: Date): Array<Transfer> {
    return [
      {
        ...Helper.createTransferTemplate,
        id: id(),
        debit_account_id: Helper.accountIds.bookmarkDebit,
        credit_account_id: Helper.accountIds.bookmarkCredit,
        amount: 0n,
        user_data_64: BigInt(when.getTime()),
        ledger: Helper.ledgerIds.globalControl,
        code: TransferCode.Sweep_Bookmark,
        flags: 0
      }
    ]
  }

  public buildTransfersExpire(
    paymentMetas: Array<PaymentMeta>,
    context: ContextPayments,
    netDebitCaps: Array<NetDebitCap>
  ): Array<Transfer> {
    const dfspCurrencies = Helper.toMapByDfspAndCurrency(context.dfspCurrencies)
    const currencyConfigs = Helper.toMapBy(context.currencyConfigs, item => item.currency)
    const netDebitCapMap = Helper.toMapByDfspAndCurrency(netDebitCaps)

    const transfers: Array<Transfer> = []
    for (const paymentMeta of paymentMetas) {
      const currencyConfig = currencyConfigs[paymentMeta.currency]
      assert(
        currencyConfig,
        `No currencyConfig found for paymentMeta.currency: ${paymentMeta.currency}.`
      )
      const amountTigerBeetle = Helper.fromMojaloopAmount(
        paymentMeta.amount, currencyConfig.assetScale
      )
      const prepareId = Helper.fromMojaloopId(paymentMeta.id)
      const dfspCurrencyPayer = dfspCurrencies[`${paymentMeta.payerId}:${paymentMeta.currency}`]
      assert(
        dfspCurrencyPayer,
        `dfspCurrency not found for payerId: ${paymentMeta.payerId}` +
        ` + currency: ${paymentMeta.currency}.`
      )
      const dfspCurrencyPayee = dfspCurrencies[`${paymentMeta.payeeId}:${paymentMeta.currency}`]
      assert(
        dfspCurrencyPayee,
        `dfspCurrency not found for payeeId: ${paymentMeta.payeeId}` +
        ` currency: ${paymentMeta.currency}.`
      )

      const netDebitCapPayer = netDebitCapMap[`${paymentMeta.payerId}:${paymentMeta.currency}`]
      assert(
        netDebitCapPayer,
        `net debit cap not found for payerId: ${paymentMeta.payerId}` +
        ` currency: ${paymentMeta.currency}.`
      )
      const netDebitCapPayee = netDebitCapMap[`${paymentMeta.payeeId}:${paymentMeta.currency}`]
      assert(
        netDebitCapPayee,
        `net debit cap not found for payeeId: ${paymentMeta.payeeId}` +
        ` currency: ${paymentMeta.currency}.`
      )

      transfers.push(
        // 1. Abort the logical payment.
        {
          ...Helper.createTransferTemplate,
          id: id(),
          pending_id: prepareId,
          debit_account_id: 0n,
          credit_account_id: 0n,
          user_data_128: prepareId,
          amount: 0n,
          ledger: 0,
          code: 0,
          flags: TransferFlags.linked | TransferFlags.void_pending_transfer,
        },
        // 2. Move funds to return.
        {
          ...Helper.createTransferTemplate,
          id: id(),
          debit_account_id: dfspCurrencyPayer.reserved,
          credit_account_id: dfspCurrencyPayer.return,
          amount: amountTigerBeetle,
          user_data_128: prepareId,
          ledger: currencyConfig.idOperation,
          code: TransferCode.Clearing_Credit,
          flags: 0
        },
      )
    }

    return transfers
  }

  /**
   * Given a list of settlement updates, build the TigerBeetle transfers to prepare the settlement.
   */
  public buildTransfersSettlementPrepare(
    settlementId: number,
    updates: Array<SettlementUpdateV2>,
    context: {
      legs: Record<string, SettlementLegMeta>,
      dfspCurrencies: Record<string, DfspCurrency>,
      currencyConfigs: Record<string, CurrencyConfig>
    }
  ): Array<Transfer> {
    const transfers: Array<Transfer> = []
    updates.forEach(update => {
      const leg = context.legs[update.accountId.toString()]
      assert(leg)
      const dfspCurrency = context.dfspCurrencies[`${leg.dfspId}:${leg.currency}`]
      const currencyConfig = context.currencyConfigs[leg.currency]
      assert(dfspCurrency)
      assert(currencyConfig)
      transfers.push(
        {
          ...Helper.createTransferTemplate,
          id: leg.debitPendingId,
          debit_account_id: leg.staging,
          credit_account_id: dfspCurrency.deposit,
          user_data_64: BigInt(settlementId),
          amount: amount_max,
          ledger: currencyConfig.idOperation,
          code: TransferCode.Settlement_Resolve,
          flags: TransferFlags.linked | TransferFlags.pending | TransferFlags.balancing_debit
        },
        {
          ...Helper.createTransferTemplate,
          id: leg.creditPendingId,
          debit_account_id: dfspCurrency.deposit,
          credit_account_id: leg.staging,
          user_data_64: BigInt(settlementId),
          amount: amount_max,
          ledger: currencyConfig.idOperation,
          code: TransferCode.Settlement_Resolve,
          flags: TransferFlags.pending | TransferFlags.balancing_credit
        }
      )
    })
    return transfers
  }

  public mapResultsSettlementPrepare(
    resultsCreateTransfers: Array<CreateTransferResult>
  ): void {
    // TODO: could these fail with a Transient error somehow?
    resultsCreateTransfers.forEach((result, idx) => {
      if (result.status === CreateTransferStatus.created) return
      // Non-fatal error, the pending transfers already exist.

      if (result.status === CreateTransferStatus.exists) return
      if (result.status === CreateTransferStatus.linked_event_failed) return

      const statusStr = CreateTransferStatus[result.status]
      throw new Error(`createTransfers unhandled error at idx: ${idx}, status: ${statusStr}.`)
    })
  }

  public buildTransfersSettlementCommitFollowup(
    actionFollowup: { direction: 'WITHDRAW' | 'DEPOSIT', amount: bigint },
    dfspCurrency: DfspCurrency,
    currencyConfig: CurrencyConfig,
    netDebitCap: NetDebitCap,
  ): Array<Transfer> {
    switch (actionFollowup.direction) {
      case 'WITHDRAW': {
        if (netDebitCap.type === 'UNLIMITED') {
          return [
            // Process the withdrawal.
            {
              ...Helper.createTransferTemplate,
              id: id(),
              debit_account_id: dfspCurrency.unrestricted,
              credit_account_id: dfspCurrency.deposit,
              amount: actionFollowup.amount,
              ledger: currencyConfig.idOperation,
              code: TransferCode.Withdraw,
              flags: TransferFlags.linked
            }
          ]
        }
        return [
          // Sweep Restricted funds to Unrestricted.
          {
            ...Helper.createTransferTemplate,
            id: id(),
            debit_account_id: dfspCurrency.restricted,
            credit_account_id: dfspCurrency.unrestricted,
            amount: amount_max,
            ledger: currencyConfig.idOperation,
            code: TransferCode.Net_Debit_Cap_Sweep_To_Unrestricted,
            flags: TransferFlags.linked | TransferFlags.balancing_debit
          },
          // Process the withdrawal.
          {
            ...Helper.createTransferTemplate,
            id: id(),
            debit_account_id: dfspCurrency.unrestricted,
            credit_account_id: dfspCurrency.deposit,
            amount: actionFollowup.amount,
            ledger: currencyConfig.idOperation,
            code: TransferCode.Withdraw,
            flags: TransferFlags.linked
          },
          ...this.transferTemplateNDC(netDebitCap.amount, dfspCurrency, currencyConfig)
        ]
      }
      case 'DEPOSIT': {
        const tranferDeposit = {
          ...Helper.createTransferTemplate,
          id: id(),
          debit_account_id: dfspCurrency.deposit,
          credit_account_id: dfspCurrency.unrestricted,
          amount: actionFollowup.amount,
          ledger: currencyConfig.idOperation,
          code: TransferCode.Deposit,
          flags: 0
        }
        if (netDebitCap.type === 'UNLIMITED') {
          return [tranferDeposit]
        }

        tranferDeposit.flags = TransferFlags.linked
        return [
          tranferDeposit,
          ...this.transferTemplateNDC(netDebitCap.amount, dfspCurrency, currencyConfig)
        ]
      }
    }
  }

  public buildTransferSettlementAbort(context: SettlementContext): Array<Transfer> {
    assert(context.legs.length > 0)
    const settlementId = context.meta.id

    const transfers: Array<Transfer> = []
    for (const leg of context.legs) {
      const dfspCurrency = context.dfspCurrencies[`${leg.dfspId}:${leg.currency}`]
      const currencyConfig = context.currencyConfigs[leg.currency]
      assert(dfspCurrency, `no dfspCurrency found for: ${leg.dfspId}:${leg.currency}.`)
      assert(currencyConfig)

      transfers.push(
        // Abort debit side.
        {
          ...Helper.createTransferTemplate,
          id: id(),
          pending_id: leg.debitPendingId,
          debit_account_id: leg.staging,
          credit_account_id: dfspCurrency.deposit,
          user_data_64: BigInt(settlementId),
          amount: 0n,
          code: TransferCode.Settlement_Resolve,
          ledger: currencyConfig.idOperation,
          flags: TransferFlags.linked | TransferFlags.void_pending_transfer,
        },
        // Abort credit side.
        {
          ...Helper.createTransferTemplate,
          id: id(),
          pending_id: leg.creditPendingId,
          debit_account_id: dfspCurrency.deposit,
          credit_account_id: leg.staging,
          user_data_64: BigInt(settlementId),
          amount: 0n,
          code: TransferCode.Settlement_Resolve,
          ledger: currencyConfig.idOperation,
          flags: TransferFlags.linked | TransferFlags.void_pending_transfer,
        },
        // Close the staging account.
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
      )
    }

    // Unlink the last transfer.
    transfers.at(-1)!.flags &= ~TransferFlags.linked
    return transfers
  }

  public mapResultsExpire(
    resultsCreateTransfers: Array<CreateTransferResult>,
    paymentMetas: Array<PaymentMeta>
  ): Array<ExpireResult> {
    assert(resultsCreateTransfers.length === paymentMetas.length * Helper.ampFactorExpire)

    const resultsExpire: Array<ExpireResult> = []
    for (let idxPayment = 0; idxPayment < paymentMetas.length; idxPayment++) {
      const paymentMeta = paymentMetas[idxPayment]
      const resultsPayment = resultsCreateTransfers.slice(
        idxPayment * Helper.ampFactorExpire,
        (idxPayment + 1) * Helper.ampFactorExpire
      )
      assert(resultsPayment.length === Helper.ampFactorExpire)

      resultsPayment.forEach((result, idx) => {
        if (result.status === CreateTransferStatus.linked_event_failed) return
        if (idx === 0) {
          switch (result.status) {
            case CreateTransferStatus.created:
              resultsExpire.push({
                id: paymentMeta.id,
                result: 'OK',
                paymentMeta
              })
              return
            case CreateTransferStatus.pending_transfer_already_posted:
              resultsExpire.push({
                id: paymentMeta.id,
                result: 'ALREADY_FULFILED',
                paymentMeta
              })
              return
            case CreateTransferStatus.pending_transfer_not_found:
            case CreateTransferStatus.pending_transfer_already_voided:
              resultsExpire.push({
                id: paymentMeta.id,
                result: 'ALREADY_EXPIRED',
                paymentMeta
              })
              return
          }
        }
        if (result.status === CreateTransferStatus.created) return

        throw new Error(`Unhandled error at idx: ${idx}, ${CreateTransferStatus[result.status]}`)
      })
    }
    return resultsExpire
  }

  /**
   * Batch-safe wrapper around TigerBeetle's createTransfers. If the transfers exceeds the max
   * batch size, it looks for logical breaks in linked chains to split into separate batches 
   * and recombines them into a single result array.
   */
  public async createTransfersInBatches(
    client: Client,
    transfers: Array<Transfer>
  ): Promise<Array<CreateTransferResult>> {
    if (transfers.length < Helper.maxBatchSize) {
      return client.createTransfers(transfers)
    }

    // Explicit limit, just to be safe! We can change this to be higher if needed.
    const MAX_BATCHES = 100
    if (transfers.length > MAX_BATCHES * Helper.maxBatchSize) {
      throw new Error(
        `createTransfersInBatches can create max ${MAX_BATCHES * Helper.maxBatchSize} transfers.`
      )
    }

    const results: Array<CreateTransferResult> = []
    for (let idxBatch = 0; idxBatch <= MAX_BATCHES; idxBatch++) {
      if (results.length === transfers.length) return results
      if (results.length > transfers.length) throw new Error('Duplicated result somehow')

      // Go backwards from the last entry that could fit and look for the end of a linked chain.
      for (let idx = Helper.maxBatchSize - 1; idx > 0; idx--) {
        const transfer = transfers[idx]
        // We found a break.
        if ((transfer.flags & TransferFlags.linked) !== TransferFlags.linked) {
          // Mutates the original array!
          const subset = transfers.splice(0, idx)
          const resultsSubset = await client.createTransfers(subset)
          results.push(...resultsSubset)
        }

        throw new Error(`No break in linked chain found for: ${Helper.maxBatchSize} transfers.`)
      }
    }
    throw new Error(`Missing result.`)
  }

  public async lookupTransfersInBatches(
    client: Client,
    ids: Array<bigint>
  ): Promise<Array<Transfer>> {
    if (ids.length < Helper.maxBatchSize) {
      return client.lookupTransfers(ids)
    }

    // Explicit limit, just to be safe! We can change this to be higher if needed.
    const MAX_BATCHES = 100
    if (ids.length > MAX_BATCHES * Helper.maxBatchSize) {
      throw new Error(
        `lookupTransfersInBatches can lookup max ${MAX_BATCHES * Helper.maxBatchSize} transfers.`
      )
    }

    const results: Array<Transfer> = []
    for (let idxBatch = 0; idxBatch <= MAX_BATCHES; idxBatch++) {
      const idsBatch = ids.splice(0, Helper.maxBatchSize)
      const result = await client.lookupTransfers(idsBatch)
      results.push(...result)

      if (idsBatch.length < Helper.maxBatchSize) {
        // Last one.
        return results
      }
    }

    return results
  }

  public mapResultsTimeoutBookmark(results: Array<CreateTransferResult>): void {
    results.forEach((result, idx) => {
      if (result.status === CreateTransferStatus.created) return

      throw new Error(`mapResultsTimeoutBookmark unhandled tigerbeetle error at ${idx}, ${CreateTransferStatus[result.status]}`)
    })
  }

  public static fromMojaloopId(mojaloopId: string): bigint {
    assert(mojaloopId)
    // TODO: assert that this actually is a uuid

    const hex = mojaloopId.replace(/-/g, '');
    return BigInt(`0x${hex}`);
  }

  public static toMojaloopId(id: bigint): string {
    assert(id !== undefined && id !== null, 'id is required')

    // Convert bigint to hex string (without 0x prefix).
    let hex = id.toString(16);

    // Pad to 32 characters (128 bits = 16 bytes = 32 hex chars).
    hex = hex.padStart(32, '0');

    // Insert dashes to create UUID format: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx.
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
  }

  /**
    * Converts a Mojaloop amount string to a bigint representation based on the currency's scale
    */
  public static fromMojaloopAmount(amountStr: string, currencyScale: number): bigint {
    assert(currencyScale >= 0)
    assert(currencyScale <= 10)
    // Validate input
    if (typeof amountStr !== 'string') {
      throw new Error('Amount must be a string');
    }

    if (!/^-?\d+(\.\d+)?$/.test(amountStr.trim())) {
      throw new Error('Invalid amount format. Expected format: "123.45" or "123"');
    }

    const trimmed = amountStr.trim();
    const [integerPart, decimalPart = ''] = trimmed.split('.');

    const normalizedDecimal = decimalPart.padEnd(currencyScale, '0').slice(0, currencyScale);
    const combinedStr = integerPart + normalizedDecimal;

    return BigInt(combinedStr);
  }


  /**
    * Checks that the fulfilment matches the preimage
    * 
    * From the Mojaloop FSPIOP Specification v1.1:
    * https://docs.mojaloop.io/api/fspiop/v1.1/api-definition.html#interledger-payment-request-2
    * 
    * > The fulfilment is submitted to the Payee FSP ledger to instruct the ledger to commit the 
    * > reservation in favor of the Payee. The ledger will validate that the SHA-256 hash of the
    * > fulfilment matches the condition attached to the transfer. If it does, it commits the 
    * > reservation of the transfer. If not, it rejects the transfer and the Payee FSP rejects the 
    * > payment and cancels the previously-performed reservation.
    * 
    */
  public static validateFulfilmentAndCondition(fulfilment: string, condition: string):
    InterledgerValidationResult {
    try {
      assert(fulfilment)
      assert(condition)
      const preimage = Buffer.from(fulfilment, 'base64url')
      if (preimage.length !== 32) {
        return {
          type: 'FAIL',
          reason: 'Interledger preimages must be exactly 32 bytes'
        }
      }

      const calculatedCondition = crypto.createHash('sha256')
        .update(preimage)
        .digest('base64url')

      if (calculatedCondition !== condition) {
        return {
          type: 'FAIL',
          reason: 'Condition and Fulfillment mismatch'
        }
      }

      return {
        type: 'PASS'
      }
    } catch (err: any) {
      return {
        type: "FAIL",
        reason: err.message
      }
    }
  }

  /**
   * Convert from a real positive number money amount to a TigerBeetle Ledger representation.
   */
  public static toTigerBeetleAmount(input: number, assetScale: number): bigint {
    assert(input >= 0, `toTigerBeetleAmount expected 0 or positive number`)
    assert(assetScale >= -7)
    assert(assetScale <= 8)
    const valueMultiplier = 10 ** assetScale

    // we have to do this before converting to BigInt because input could be a decimal.
    // TODO: be careful here! Sometimes this is becoming crazy numbers like
    // 65080.99999999999
    const tigerBeetleAmount = Math.round(input * valueMultiplier)
    if (tigerBeetleAmount > Number.MAX_SAFE_INTEGER) {
      throw new Error(`toTigerBeetleAmount() - lost precision`)
    }

    // TODO: be careful here!
    return BigInt(tigerBeetleAmount)
  }

  /**
   * Convert from an TigerBeetle Ledger representation of an amount to a real amount.
   */
  public static toRealAmount(input: bigint, assetScale: number): number {
    assert(assetScale >= -7)
    assert(assetScale <= 8)
    const valueDivisor = 10 ** assetScale

    if (input === 0n) {
      return 0
    }

    if (input > BigInt(Number.MAX_SAFE_INTEGER) ||
      input < BigInt(Number.MIN_SAFE_INTEGER)
    ) {
      throw new Error(`toRealAmount() failed: realAmount is outside of safe range.`)
    }

    return Number(input) / valueDivisor
  }

  public static stringify(accountOrTransfer: Account | Transfer): string {
    // We could make this context aware to map the ledger ids etc.
    return JSON.stringify(accountOrTransfer, bigIntReplacer, 2)
  }

  // Backwards compatibility, sort by createdDate, then Currency, then ledgerAccountType.
  public static legacyAccountComparator(a: LegacyLedgerAccountNoValue, b: LegacyLedgerAccountNoValue): number {
    if (a.createdDate.getTime() === b.createdDate.getTime()) {
      return `${a.currency}_${a.ledgerAccountType}`.localeCompare(`${b.currency}_${b.ledgerAccountType}`)
    }

    return a.createdDate.getTime() - b.createdDate.getTime()
  }

  public static successEmpty() {
    return {
      type: 'SUCCESS' as 'SUCCESS'
    }
  }

  public static failure(error: any) {
    return {
      type: "FAILURE" as 'FAILURE',
      error
    }
  }

  /**
   * Util to map from a PrepareDTO -> PaymentMeta.
   */
  public static prepareDtoToPaymentMeta(
    prepare: CreatePaymentDto,
    context: {
      payerLocation: ParticipantLocation,
      payeeLocation: ParticipantLocation,
    }): PaymentMeta {
    return {
      id: prepare.transferId,
      currency: prepare.amount.currency,
      amount: prepare.amount.amount,
      expiration: new Date(prepare.expiration),
      payerId: prepare.payerFsp,
      payeeId: prepare.payeeFsp,
      payerLocation: context.payerLocation,
      payeeLocation: context.payeeLocation,
      ilpCondition: prepare.condition,
      ilpPacket: prepare.ilpPacket,
    }
  }

  /**
   * Utility function to convert from an Array<T> to a Record<string, T>.
   */
  public static toMapBy<T>(items: T[], key: (item: T) => string): Record<string, T> {
    return items.reduce((acc, curr) => {
      acc[key(curr)] = curr
      return acc
    }, {} as Record<string, T>)
  }

  public static toMapByDfspAndCurrency<T extends { dfspId: string, currency: string }>(items: T[]): Record<string, T> {
    const key = (item: T) => `${item.dfspId}:${item.currency}`
    return items.reduce((acc, curr) => {
      acc[key(curr)] = curr
      return acc
    }, {} as Record<string, T>)
  }

  public static toLedgerAccount(inputs: Array<InternalDfspCurrency>): Array<LedgerAccount> {
    return inputs.map(input => {
      const result: LedgerAccount = {
        id: input.id,
        code: input.accountCode,
        currency: input.currency,
        status: ((input.flags & AccountFlags.closed) === AccountFlags.closed) ? 'DISABLED' : 'ENABLED',
        creditsPending: input.credits_pending,
        creditsPosted: input.credits_posted,
        debitsPending: input.debits_pending,
        debitsPosted: input.debits_posted,
      }

      return result
    })
  }

  public static hydratePayment(transfer: Transfer, paymentMeta: PaymentMeta, fulfil: FulfilMeta): PayloadFinalizedTransfer {
    // Finalized burned prepare.
    if (transfer.code === TransferCode.Clearing_Burn_Id) {
      const timestamp = transfer.user_data_64
      const completedTimestamp = new Date(Number(timestamp))
      // Backwards compatibilty - MySQL stores timestamp to seconds precision.
      completedTimestamp.setMilliseconds(0)

      return {
        completedTimestamp,
        transferState: 'ABORTED'
      }
    }

    assert.equal(transfer.code, TransferCode.Clearing_Active_Check, 'Invalid transfer code.')

    // If we have a FulfilMeta, then we know the Payment is complete.
    // Ideally we would be able to check the TigerBeetle payment status.
    if (fulfil && fulfil.fulfilment) {
      assert(fulfil.fulfiledAt)
      return {
        fulfilment: fulfil.fulfilment,
        completedTimestamp: fulfil.fulfiledAt,
        transferState: 'COMMITTED'
      }
    }

    throw new Error('Lewis didnt finish implementing me yet!')
  }

  /**
   * If we don't have the FulfilMeta, we still have enough information to imply an aborted Payment.
   */
  public static hydratePaymentPartial(transfer: Transfer): PayloadFinalizedTransfer {
    assert(transfer.code === TransferCode.Clearing_Burn_Id)
    if (transfer.code === TransferCode.Clearing_Burn_Id) {
      const timestamp = transfer.user_data_64
      const completedTimestamp = new Date(Number(timestamp))
      // Backwards compatibilty - MySQL stores timestamp to seconds precision.
      completedTimestamp.setMilliseconds(0)

      return {
        completedTimestamp,
        transferState: 'ABORTED'
      }
    }

    throw new Error('Lewis didnt finish implementing me yet!')
  }



  /**
   * Format a list of TigerBeetle transfers as a DRCR snippet.
   */
  public static formatTransfersAsDRCR(
    transfers: Array<Transfer>,
    dfspCurrencies: Array<DfspCurrency>,
    dfspRoots: Array<DfspRoot>,
    currencyConfig: CurrencyConfig
  ): string {
    // Build reverse mapping from account id -> account name
    const accountIdToName: Record<string, string> = {
      // Global control accounts
      [Helper.accountIds.devNull.toString()]: 'dev_null',
      [Helper.accountIds.prepareBurn.toString()]: 'prepare_burn',
      [Helper.accountIds.bookmarkDebit.toString()]: 'bookmark_debit',
      [Helper.accountIds.bookmarkCredit.toString()]: 'bookmark_credit',
    }

    // Add dfsp root accounts
    for (const dfspRoot of dfspRoots) {
      accountIdToName[dfspRoot.id.toString()] = `${dfspRoot.dfspId}:root`
    }

    // Add dfsp currency accounts
    for (const dfspCurrency of dfspCurrencies) {
      accountIdToName[dfspCurrency.deposit.toString()] = `${dfspCurrency.dfspId}:deposit`
      accountIdToName[dfspCurrency.unrestricted.toString()] = `${dfspCurrency.dfspId}:unrestricted`
      accountIdToName[dfspCurrency.unrestrictedLock.toString()] = `${dfspCurrency.dfspId}:unrestricted_lock`
      accountIdToName[dfspCurrency.netDebitCapSet.toString()] = `${dfspCurrency.dfspId}:ndc_set`
      accountIdToName[dfspCurrency.netDebitCapSetUtil.toString()] = `${dfspCurrency.dfspId}:ndc_set_util`
      accountIdToName[dfspCurrency.restricted.toString()] = `${dfspCurrency.dfspId}:restricted`
      accountIdToName[dfspCurrency.reserved.toString()] = `${dfspCurrency.dfspId}:reserved`
      accountIdToName[dfspCurrency.commitedOutgoing.toString()] = `${dfspCurrency.dfspId}:committed_outgoing`
      accountIdToName[dfspCurrency.clearingCredit.toString()] = `${dfspCurrency.dfspId}:clearing_credit`
      accountIdToName[dfspCurrency.clearingSetup.toString()] = `${dfspCurrency.dfspId}:clearing_setup`
      accountIdToName[dfspCurrency.clearingLimit.toString()] = `${dfspCurrency.dfspId}:clearing_limit`
      accountIdToName[dfspCurrency.control.toString()] = `${dfspCurrency.dfspId}:control`
      accountIdToName[dfspCurrency.netDebitCap.toString()] = `${dfspCurrency.dfspId}:net_debit_cap`
    }

    // Build mapping from transfer id -> index for pending references
    const transferIdToIdx: Record<string, number> = {}
    transfers.forEach((t, idx) => {
      transferIdToIdx[t.id.toString()] = idx
    })

    const lines: Array<string> = []

    for (let idx = 0; idx < transfers.length; idx++) {
      const transfer = transfers[idx]

      // Resolve account names
      const debitName = accountIdToName[transfer.debit_account_id.toString()]
        ?? `unknown(${transfer.debit_account_id})`
      const creditName = accountIdToName[transfer.credit_account_id.toString()]
        ?? `unknown(${transfer.credit_account_id})`

      // Determine currency label based on ledger
      let currencyLabel: string
      if (transfer.ledger === Helper.ledgerIds.globalControl) {
        currencyLabel = 'GLB'
      } else if (transfer.ledger === currencyConfig.idOperation) {
        currencyLabel = currencyConfig.currency
      } else if (transfer.ledger === currencyConfig.idControl) {
        currencyLabel = 'CTL'
      } else {
        currencyLabel = `L${transfer.ledger}`
      }

      // Format amount - use amount_max representation or scaled real amount
      let amountStr: string
      if (transfer.amount === amount_max) {
        amountStr = 'MAX'
      } else {
        const realAmount = Helper.toRealAmount(transfer.amount, currencyConfig.assetScale)
        amountStr = realAmount.toString()
      }

      // Decode flags
      const flagNames: Array<string> = []
      if (transfer.flags & TransferFlags.linked) flagNames.push('linked')
      if (transfer.flags & TransferFlags.pending) flagNames.push('pending')
      if (transfer.flags & TransferFlags.post_pending_transfer) flagNames.push('post_pending_transfer')
      if (transfer.flags & TransferFlags.void_pending_transfer) flagNames.push('void_pending_transfer')
      if (transfer.flags & TransferFlags.balancing_debit) flagNames.push('balancing_debit')
      if (transfer.flags & TransferFlags.balancing_credit) flagNames.push('balancing_credit')
      if (transfer.flags & TransferFlags.closing_debit) flagNames.push('closing_debit')
      if (transfer.flags & TransferFlags.closing_credit) flagNames.push('closing_credit')

      // Build the line
      let line = `${currencyLabel} DR ${debitName.padEnd(25)} CR ${creditName.padEnd(25)} ${amountStr.padStart(10)}`

      // Add flags if any
      if (flagNames.length > 0) {
        line += ` ${flagNames.join(',')}`
      }

      // Add pending reference if this refers to another transfer
      if (transfer.pending_id !== 0n) {
        const pendingIdx = transferIdToIdx[transfer.pending_id.toString()]
        if (pendingIdx !== undefined) {
          line += ` ^${pendingIdx}`
        } else {
          line += ` ^?`
        }
      }

      lines.push(line)
    }

    return lines.join('\n')
  }


}

const bigIntReplacer = (_key: string, value: unknown) =>
  typeof value === 'bigint' ? value.toString() : value
