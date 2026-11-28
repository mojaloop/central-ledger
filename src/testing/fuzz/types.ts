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

 * TigerBeetle
 - Lewis Daly <lewis@tigerbeetle.com>
 --------------

 ******/

import assert from "node:assert"

export class Account {
  private _debitsPending: bigint = 0n
  private _creditsPending: bigint = 0n
  private _debitsPosted: bigint = 0n
  private _creditsPosted: bigint = 0n
  private _closed: boolean = false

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

  public debitPending(amount: bigint): void {
    this.invariantsAccount()
    this.invariantsDebit(amount)
    this._debitsPending += amount
  }

  public creditPending(amount: bigint): void {
    this.invariantsAccount()
    this.invariantsCredit(amount)
    this._creditsPending += amount
  }

  public debitPostPending(amount: bigint): void {
    this.invariantsAccount()
    assert(this._debitsPending >= amount, `Expected a pending amount >= ${amount}.`)
    this._debitsPending -= amount
    this._debitsPosted += amount
  }

  public creditPostPending(amount: bigint): void {
    this.invariantsAccount()
    assert(this._creditsPending >= amount, `Expected a pending amount >= ${amount}.`)
    this._creditsPending -= amount
    this._creditsPosted += amount
  }

  public debitVoidPending(amount: bigint): void {
    this.invariantsAccount()
    assert(this._debitsPending >= amount, `Expected a pending amount >= ${amount}.`)
    this._debitsPending -= amount
  }

  public creditVoidPending(amount: bigint): void {
    this.invariantsAccount()
    assert(this._creditsPending >= amount, `Expected a pending amount >= ${amount}.`)
    this._creditsPending -= amount
  }

  public debit(amount: bigint): void {
    this.invariantsAccount()
    this.invariantsDebit(amount)
    this._debitsPosted += amount
  }

  public credit(amount: bigint): void {
    this.invariantsAccount()
    this.invariantsCredit(amount)
    this._creditsPosted += amount
  }

  public close(): void {
    this._closed = true
  }

  public open(): void {
    this._closed = false
  }

  get status(): 'ENABLED' | 'DISABLED' {
    if (this._closed) return 'DISABLED'
    return 'ENABLED'
  }

  private invariantsAccount(): void {
    if (this._closed) {
      throw new Error(`Account is closed.`)
    }
  }

  private invariantsDebit(amount: bigint): void {
    if (this.debitsMustNotExceedCredits) {
      // Reference:
      // https://docs.tigerbeetle.com/reference/account/#flagsdebits_must_not_exceed_credits
      if ((this._debitsPending + this._debitsPosted + amount) > this._creditsPosted) {
        throw new Error(`debits must not exceed credits. ` +
          `amount: ${amount}, available: ${this.netCredits}.`
        )
      }
    }
  }

  private invariantsCredit(amount: bigint): void {
    if (this.creditsMustNotExceedDebits) {
      // Reference:
      // https://docs.tigerbeetle.com/reference/account/#flagscredits_must_not_exceed_debits
      if ((this._creditsPending + this._creditsPosted + amount) > this._debitsPosted) {
        throw new Error(`credits must not exceed debits. ` +
          `amount: ${amount}, available: ${this.netDebits}.`
        )
      }
    }
  }

  get debitsPending() {
    return this._debitsPending
  }

  get debitsPosted() {
    return this._debitsPosted
  }

  get netDebits() {
    return this._debitsPosted - this._creditsPosted - this._creditsPending
  }

  get creditsPending() {
    return this._creditsPending
  }

  get creditsPosted() {
    return this._creditsPosted
  }

  get netCredits() {
    return this._creditsPosted - this._debitsPosted - this._debitsPending
  }
}

export enum AccountFlag {
  creditsMustNotExceedDebits = 'creditsMustNotExceedDebits',
  debitsMustNotExceedCredits = 'debitsMustNotExceedCredits'
}

export type Payment = {
  payer: string,
  payee: string,
  amount: bigint,
  ts: Date,
}

export type GrossObligation = {
  dfspToScheme: bigint, // Total that the dfsp owes the scheme for all payments in settlement.
  schemeToDfsp: bigint, // Total that the scheme owes the dfsp for all payments in settlement.
}

export type OptionsSettlement = {
  // The contiguous date ranges to settle
  windows: Array<[Date, Date]>
}