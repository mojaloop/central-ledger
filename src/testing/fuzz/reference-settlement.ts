import assert from "node:assert"
import { BalanceSheet } from "../../domain/ledger/shared/reporter"
import { 
  AccountCode, 
  LedgerAccount, 
  LegacyLedgerAccount, 
  LegacyLimitItem 
} from "../../domain/ledger/shared/types"

export type OptionsSettlement = {
  // The contiguous date ranges to settle
  windows: Array<[Date, Date]>
}

class AccountSet {
  // TODO: not sure what fidelity we need to model the individual accounts.
  public deposit: Account = new Account([])
  public unrestricted: Account = new Account([AccountFlag.debitsMustNotExceedCredits])

  public getAccounts(): Array<Account> {
    return [
      this.deposit,
      this.unrestricted
    ]
  }

  public toDfspAccounts(now: Date): Array<LegacyLedgerAccount> {
    return [
      {
        id: 0n,
        ledgerAccountType: 'POSITION',
        currency: 'USD',
        isActive: true,
        value: Number(this.unrestricted.netCredits),
        reservedValue: 0,
        changedDate: now,
        createdDate: now,
      },
      {
        id: 1n,
        ledgerAccountType: 'SETTLEMENT',
        currency: 'USD',
        isActive: true,
        value: Number(this.deposit.netDebits),
        reservedValue: 0,
        changedDate: now,
        createdDate: now,
      }
    ]
  }

  public toDfspAccountsExtended(): Array<LedgerAccount> {
    const currency = 'USD'
    const zero = { 
      creditsPending: 0n, 
      creditsPosted: 0n, 
      debitsPending: 0n, 
      debitsPosted: 0n 
    }

    return [
      {
        id: 0n,
        code: AccountCode.Deposit,
        currency,
        status: 'ENABLED',
        creditsPosted: this.deposit.credits,
        debitsPosted: this.deposit.debits,
        creditsPending: 0n,
        debitsPending: 0n,
      },
      {
        id: 1n,
        code: AccountCode.Unrestricted,
        currency,
        status: 'ENABLED',
        creditsPosted: this.unrestricted.credits,
        debitsPosted: this.unrestricted.debits,
        creditsPending: 0n,
        debitsPending: 0n,
      },
      { id: 2n, code: AccountCode.Unrestricted_Lock, currency, status: 'ENABLED', ...zero },
      { id: 3n, code: AccountCode.Restricted, currency, status: 'ENABLED', ...zero },
      { id: 4n, code: AccountCode.Reserved, currency, status: 'ENABLED', ...zero },
      { id: 5n, code: AccountCode.Committed_Outgoing, currency, status: 'ENABLED', ...zero },
      { id: 6n, code: AccountCode.Clearing_Credit, currency, status: 'ENABLED', ...zero },
      { id: 7n, code: AccountCode.Clearing_Setup, currency, status: 'ENABLED', ...zero },
      { id: 8n, code: AccountCode.Clearing_Limit, currency, status: 'ENABLED', ...zero },
    ]
  }
}

class Account {
  // For this simple model, we don't need to distinguish between pending and posted.
  // If we want to add pending withdrawals, we can add this detail in the future.
  private _debits: bigint = 0n
  private _credits: bigint = 0n
  private debitsMustNotExceedCredits: boolean
  private creditsMustNotExceedDebits: boolean

  constructor(flags: Array<AccountFlag>) {
    this.debitsMustNotExceedCredits = false
    this.creditsMustNotExceedDebits = false

    if (flags.includes(AccountFlag.debitsMustNotExceedCredits)) {
      this.debitsMustNotExceedCredits = true
    }

    if (flags.includes(AccountFlag.creditsMustNotExceedDebits)) {
      this.creditsMustNotExceedDebits = true
    }
  }

  public debit(amount: bigint): void {
    const debitsNew = this._debits + amount
    if (this.debitsMustNotExceedCredits) {
      if (debitsNew > this._credits) {
        throw new Error(`debits must not exceed credits. ` + 
          `debits: ${this._debits}, credits: ${this._credits}, amount: ${amount}, available: ${this.netCredits}.`
        )
      }
    }

    this._debits = debitsNew
  }

  public credit(amount: bigint): void {
    const creditsNew = this._credits + amount
    if (this.creditsMustNotExceedDebits) {
      if (creditsNew > this._debits) {
        throw new Error(`credits must not exceed debits. ` +
          `debits: ${this._debits}, credits: ${this._credits}, amount: ${amount}, available: ${this.netDebits}.`
        )
      }
    }

    this._credits = creditsNew
  }

  get debits() {
    return this._debits
  }

  get netDebits() {
    return this._debits - this._credits
  }

  get credits() {
    return this._credits
  }

  get netCredits() {
    return this._credits - this._debits
  }
}

enum AccountFlag {
  creditsMustNotExceedDebits = 'creditsMustNotExceedDebits',
  debitsMustNotExceedCredits = 'debitsMustNotExceedCredits'
}

export type Payment = {
  payer: string, 
  payee: string, 
  amount: bigint, 
  ts: Date
}

export type NetObligation = {
  direction: 'NONE'
} | {
  direction: 'OWING' | 'OWED',
  amount: bigint
}

/**
 * Simplified reference model for how settlement works. We use this along with our fuzz tests
 * to check that our settlement implementation is valid.
 */
export default class ReferenceSettlement {
  private dfsps: Record<string, AccountSet> = {}
  private paymentsUnsettled: Array<Payment> = []

  constructor(private ids: Array<string>) {
    this.ids.forEach(dfspId => this.dfsps[dfspId] = new AccountSet())
  }

  /**
   * Deposit funds to a dfsp's account.
   */
  public deposit(dfspId: string, amount: bigint): void {
    // DR dfsp:Deposit CR dfsp:Unrestricted <amount>
    const dfsp = this.getDfsp(dfspId)
    dfsp.deposit.debit(amount)
    dfsp.unrestricted.credit(amount)
    this.checkBalances()
  }

  /**
   * Withdraw funds from dfsps's account.
   */
  public withdraw(dfspId: string, amount: bigint): void {
    // DR dfsp:Unrestricted CR dfsp:Deposit <amount>
    const dfsp = this.getDfsp(dfspId)
    dfsp.unrestricted.debit(amount)
    dfsp.deposit.credit(amount)
    this.checkBalances()
  }

  /**
   * Debit payer, credit payee.
   * `ts` is used to later identify the payment when setting.
   */
  public pay(payment: Payment) {
    const payer = this.getDfsp(payment.payer)
    const payee = this.getDfsp(payment.payee)

    payer.unrestricted.debit(payment.amount)
    payee.unrestricted.credit(payment.amount)

    this.paymentsUnsettled.push(payment)

    this.checkBalances()
  }

  public settle(options: OptionsSettlement): void {
    assert(options)
    assert(options.windows.length === 1, 'Only single window is currently supported.')
    const [start, end] = options.windows[0]

    const paymentsMatch = []
    const paymentsUnmatch = []
    for (const payment of this.paymentsUnsettled) {
      if (payment.ts >= start && payment.ts <= end) {
        paymentsMatch.push(payment)
      } else {
        paymentsUnmatch.push(payment)
      }
    }
    this.paymentsUnsettled = paymentsUnmatch

    if (paymentsMatch.length === 0) return

    // For each dfsp pair, sum up the obligations.
    const dfspToScheme: Record<string, bigint> = {}
    const schemeToDfsp: Record<string, bigint> = {}
    const netObligations: Record<string, NetObligation> = {}
    for (const dfsp of Object.keys(this.dfsps)) {
      dfspToScheme[dfsp] = 0n
      schemeToDfsp[dfsp] = 0n
    }
    
    for (const payment of paymentsMatch) {
      // When the dfsp is a Payer, dfsp increases it's obligation to the scheme.
      // When the dfsp is a Payee, the scheme increases it's obligation to the dfsp.
      dfspToScheme[payment.payer] = dfspToScheme[payment.payer] + payment.amount
      schemeToDfsp[payment.payee] = schemeToDfsp[payment.payee] + payment.amount
    }

    for (const dfsp of Object.keys(this.dfsps)) {
      const toScheme = dfspToScheme[dfsp]
      const toDfsp = schemeToDfsp[dfsp]
      
      if (toScheme === toDfsp) {
        netObligations[dfsp] = { direction: 'NONE'}
        continue
      }

      if (toScheme > toDfsp) {
        netObligations[dfsp] = { direction: 'OWING', amount: toScheme - toDfsp }
        continue
      }

      if (toDfsp > toScheme) {
        netObligations[dfsp] = { direction: 'OWED', amount: toDfsp - toScheme  }
        continue
      }
    }

    const sum = Object.values(netObligations).reduce((acc, curr) => {
      if (curr.direction === 'NONE') return acc
      if (curr.direction === 'OWED') return acc - curr.amount
      if (curr.direction === 'OWING') return acc + curr.amount

      return acc
    }, 0n)
    assert.equal(sum, 0n, 'Expected net movements to sum to zero.')

    // Now run the settlement.
    // TODO: make this proper double entry by using a balancing account.
    for (const [dfspId, accounts] of Object.entries(this.dfsps)) {
      const netObligation = netObligations[dfspId]
      if (netObligation.direction === 'NONE')  continue

      if (netObligation.direction === 'OWED') {
        accounts.deposit.debit(netObligation.amount)
        // Now withdraw to reset the position.
        accounts.unrestricted.debit(netObligation.amount)
        accounts.deposit.credit(netObligation.amount)
      }
      if (netObligation.direction === 'OWING') {
        accounts.deposit.credit(netObligation.amount)
        // Now deposit to reset the position.
        accounts.deposit.debit(netObligation.amount)
        accounts.unrestricted.credit(netObligation.amount)
      }
    }

    this.checkBalances()
  }

  public getBalance(dfspId: string): AccountSet {
    return this.getDfsp(dfspId)
  }

  private getDfsp(dfspId: string): AccountSet {
    const dfsp = this.dfsps[dfspId]
    assert(dfsp, `No dfsp '${dfspId}' found.`)
    return dfsp
  }

  /**
   * Sum of debits must equal sum of credits.
   */
  private checkBalances(): void {
    let sumDebits = 0n
    let sumCredits = 0n

    Object.values(this.dfsps).forEach(accountSet => {
      const accounts = accountSet.getAccounts()
      accounts.forEach(account => {
        sumDebits += account.debits
        sumCredits += account.credits
      })
    })

    assert.equal(sumDebits, sumCredits)
  }

  /**
   * Build a balance sheet that we can compare to the fuzzer's balance sheet.
   */
  public balanceSheet(now: Date): BalanceSheet {
    const dfspAccounts: Record<string, Array<LegacyLedgerAccount>> = {}
    const netDebitCaps: Record<string, Array<LegacyLimitItem>> = {}
    const dfspAccountsExtended: Record<string, Array<LedgerAccount>> = {}

    for (const dfspId of this.ids) {
      const accountSet = this.dfsps[dfspId]
      dfspAccounts[dfspId] = accountSet.toDfspAccounts(now)
      dfspAccountsExtended[dfspId] = accountSet.toDfspAccountsExtended()
      netDebitCaps[dfspId] = []
    }

    return new BalanceSheet({
      generatedAt: now,
      dfspAccounts,
      netDebitCaps,
      dfspAccountsExtended,
      currencyConfigs: [{
        currency: 'USD', 
        assetScale: 2,
        idOperation: 101,
        idControl: 102,
        settlementBalance: 900n
      }],
    })
  }
}
