import assert from "node:assert"
import { Enum, LedgerAccountTypeEnum } from '@mojaloop/central-services-shared'
import { PrepareHandlerInput } from '../handlers/payment-prepare'
import { FulfilHandlerInput } from '../handlers/payment-fulfil'
import Logger from "@mojaloop/central-services-logger"
import Harness from './harness/harness'
import ParticipantService from '../domain/participant/index'
import SettlementWindowModel from '../models/settlementWindow'
import SettlementDomain from '../domain/settlement'
import TransferDomain from '../domain/transfer'

const { ilpFactory, ILP_VERSIONS } = require('@mojaloop/sdk-standard-components').Ilp
const ilpService = ilpFactory(ILP_VERSIONS.v1, { secret: 'password', logger: Logger })

export interface CreateSettlementModelPayload {
  name: string
  settlementGranularity: string
  settlementInterchange: string
  settlementDelay: string
  currency: string
  requireLiquidityCheck: boolean
  ledgerAccountType: string
  settlementAccountType: string
  autoPositionReset: boolean
}

export interface CreateHubPayload {
  currencies: Array<string>
  settlementModels: Array<CreateSettlementModelPayload>
}

/**
 * Creates hub accounts and settlement models.
 */
export const createHub = async (harness: Harness, payload: CreateHubPayload): Promise<void> => {
  assert.equal(payload.currencies.length, payload.settlementModels.length)
  for (let idx = 0; idx < payload.currencies.length; idx++) {
    const currency = payload.currencies[idx]
    const settlementModel = payload.settlementModels[idx]
    await harness.ledger.createHubAccount({
      currency, settlementModel
    })
  }
}

export type CreateDfspPayload = {
  name: string,
  currencies: Array<string>,
  initialPostionsAndLimits: Array<{
    value: number,
    initialPosition: number
  }>,
  deposits: Array<number>
  isProxy: boolean
}

/**
 * Creates a DFSP.
 */
export const createDfsp = async (harness: Harness, payload: CreateDfspPayload): Promise<void> => {
  const accountTypes: Array<LedgerAccountTypeEnum> = [
    Enum.Accounts.LedgerAccountType.POSITION,
    Enum.Accounts.LedgerAccountType.SETTLEMENT
  ]
  const { name, currencies, isProxy, initialPostionsAndLimits, deposits } = payload;
  assert.equal(currencies.length, initialPostionsAndLimits.length)
  assert.equal(currencies.length, deposits.length)

  // First create on the Ledger.
  const result = await harness.ledger.createDfsp({
    dfspId: payload.name,
    currencies: payload.currencies,
    isProxy: payload.isProxy,
  })
  if (result.type === 'ALREADY_EXISTS') {
    return;
  }
  if (result.type === 'FAILURE') {
    throw result.error
  }

  // Then deposit one at a time to avoid position deadlocks.
  let idx = 0
  const depositErrors: Array<Error> = []
  for (const deposit of deposits) {
    const currency = currencies[idx]
    try {
      const result = await harness.ledger.deposit({
        // Derived id: dfspId + currency + deposit_opening
        // transferId: `${payload.name}_${currency}_deposit_opening`,
        // TODO: why did we change this to a random number?
        // Maybe this breaks the fuzzer?
        transferId: harness.prng.uuidv4(),
        dfspId: payload.name,
        currency,
        amount: deposit,
        reason: 'Initial provisioning deposit'
      })
      if (result.type === 'FAILURE') {
        throw result.error
      }
      if (result.type === 'ALREADY_EXISTS') {
        continue
      }

      await harness.ledger.setNetDebitCap({
        netDebitCapType: "LIMITED",
        dfspId: name,
        currency,
        amount: deposit,
        alarmPercentage: 10,
      })
    } catch (err: any) {
      depositErrors.push(err)
    }

    idx += 1
  }

  if (depositErrors.length > 0) {
    throw new Error(`${depositErrors.length} deposit(s) failed with errors: \n[${depositErrors.join(',')}]`)
  }
}

/**
 * Helper to get dfsp positions.
 */
export const getPositions = async (payer: string, payee: string, currency: string = 'USD') => {
  return Promise.all([getPositionAccount(payer, currency), getPositionAccount(payee, currency)])
}

/**
 * Helper to get Position account.
 */
export const getPositionAccount = async (name: string, currency: string) => {
  const account = (await ParticipantService.getAccounts(name, { currency }))
    .find(account => account.ledgerAccountType === 'POSITION')

  assert(account, `No position account found for name: ${name} + currency: ${currency}.`)
  return account;
}

export const getAccounts = async (name: string, currency?: string) => {
  if (currency) {
    const accounts = (await ParticipantService.getAccounts(name, { currency }))
    return accounts
  }

  const accounts = (await ParticipantService.getAccounts(name, {}))
  return accounts;
}

export const closeSettlementWindow = async (harness: Harness, currency: string = 'USD') => {
  const enums = harness.enums.settlementWindowState
  const windowsOpen = await SettlementWindowModel.getByParams({
    query: { state: enums.OPEN, currency }
  })
  const closedWindowIds: number[] = []
  for (const window of windowsOpen) {
    const reason = 'Test Settlement.'
    await SettlementWindowModel.process({
      settlementWindowId: window.settlementWindowId,
      reason,
    }, enums)

    await SettlementWindowModel.close(window.settlementWindowId, reason)
    closedWindowIds.push(window.settlementWindowId)
  }

  return closedWindowIds
}

export const getSettlementWindows = async (harness: Harness) => {
  const windows = await SettlementWindowModel.getByParams({
    query: { }
  })
  return windows
}

export const getOpenSettlementWindows = async (harness: Harness) => {
  const enums = harness.enums.settlementWindowState
  const windows = await SettlementWindowModel.getByParams({
    query: { state: enums.OPEN }
  })
  assert(windows.length > 0, `No open settlement window found.`)
  return windows
}

export const createSettlement = async (
  harness: Harness, 
  windowIds: Array<number>,
  currency: string = 'USD',
  reason: string = 'Test Settlement.'
) => {
  const settlementModel = `DEFERRED_MULTILATERAL_NET_${currency}`
  const payload = {
    settlementModel,
    reason,
    settlementWindows: windowIds.map(id => ({ id }))
  }
  return SettlementDomain.settlementEventTrigger(payload, harness.enums)
}

export const getSettlement = async (harness: Harness, id: number) => {
  return SettlementDomain.getById({settlementId: id}, harness.enums)
}

/**
 * Helper to set up the Hub.
 * @example
 * // Set up the hub for `USD` with default settlement model.
 * await ApiHelpers.buildHub()
 *     .deps(harness)
 *     .currency('USD')
 *     .build()
 *     .create()
 */
export function buildHub(): HubBuilder {
  return new HubBuilder()
}

/**
 * Helper to build a Dfsp and run lifecycle operations
 * @example
 * // Create dfsp 'dfsp_b' with USD and default deposit (10,000).
 * const dfsp = await ApiHelpers.buildDfsp()
 *     .deps(harness)
 *     .name('dfsp_b')
 *     .currency('USD')
 *     .build()
 *     .create()
 */
export function buildDfsp(): DfspBuilder {
  return new DfspBuilder()
}

/**
 * Helper to build both valid and invalid Mojaloop Payments. 
 * @example
 * // Create payment of $100.00 USD from dfsp_a to dfsp_b with id 1000001.
 * const payment = ApiHelpers.buildPayment()
 *   .deps(harness, TransferHandler)
 *   .parties('dfsp_a', 'dfsp_b')
 *   .transferId('1000001')
 *   .build()
 *
 * // Prepare the the payment.
 * await payment.prepare()
 *
 * // Fulfil the payment.
 * await payment.fulfil()
 * 
 */
export function buildPayment(): PaymentBuilder {
  return new PaymentBuilder()
}

/**
 * Helper to build Forex Payments. (POST /fxTransfer, PUT /fxTransfer).
 * 
 * @example
 * const forex = ApiHelpers.buildForex()
 *    .deps(harness, TransferHandler)
 *    .commitRequestId('2000002')
 *    .determiningTransferId('3000002')
 *    .parties('external_dfsp_a', 'external_dfsp_b')
 *    .amountSource('100.00', 'BWP')
 *    .amountTarget('1.00', 'USD')
 *    .build()
 *
 * // Prepare the forex.
 * await forex.prepare()
 */
export function buildForex(): ForexBuilder {
  return new ForexBuilder()
}

export interface PaymentOptions {
  harness: Harness,
  transferHandler: {
    prepare: (error: any, message: any) => Promise<void>
    fulfil: (error: any, message: any) => Promise<void>
  }
  payerFsp: string,
  payeeFsp: string,
  transferId: string,

  /**
   * The commitRequestId of the linked forex to this payment.
   */
  linkedCommitRequestId?: string
  amountComplex: {
    amount: string,
    currency: string,
  }
  date: Date,
  expirySeconds: number,
  fx: boolean
}

export class Payment {
  private options: PaymentOptions;

  public constructor(options: PaymentOptions) {
    this.options = options
  }

  public async prepare(): Promise<this> {
    this.options.transferHandler.prepare(null, [this.buildMessagePrepare()])
    await this.options.harness.redpandaDrainSmart(
      this.expectedMessagesPrepare(), this.options.transferId
    )

    return this
  }

  /**
   * Look up the Payment's status directly from the database.
   * TODO: use the ledger instead!
   */
  public async getStatus(): Promise<string> {
    const transfer = await TransferDomain.getById(this.options.transferId)
    if (!transfer) {
      return 'NOT_FOUND'
    }
    return transfer.transferState
  }

  /**
   * Build the prepare message to be passed to the kafka prepare handler.
   */
  public buildMessagePrepare() {
    const params = this.buildPostTransferParams()
    const postTransfer = buildMojaloopPostTransfer(params)
    const messageKafka = buildMessagePrepare(this.options.harness, postTransfer)

    return messageKafka
  }

  public toPrepare(): PrepareHandlerInput {
    const params = this.buildPostTransferParams()
    const postTransfer = buildMojaloopPostTransfer(params)
    const { headers, payload } = postTransfer
    const action = Enum.Events.Event.Action.PREPARE

    const message = {
      topic: this.options.harness.topicTransferPrepare.topicName,
      value: {
        metadata: { event: { action } },
        content: { headers, payload }
      }
    }

    return {
      message,
      payload,
      headers,
      transferId: payload.transferId,
      action,
      metric: `handler_transfers_${action.toLowerCase()}`,
      functionality: Enum.Events.Event.Type.TRANSFER,
      actionEnum: action
    }
  }

  private buildPostTransferParams(): PostTransferBuilderParams {
    return {
      payerFsp: this.options.payerFsp,
      payeeFsp: this.options.payeeFsp,
      transferId: this.options.transferId,
      amountComplex: {
        amount: this.options.amountComplex.amount,
        currency: this.options.amountComplex.currency,
      },
      date: this.options.date,
      expirySeconds: this.options.expirySeconds
    }
  }

  private buildPutTransferParams(state: 'COMMITTED' | 'RESERVED'): PutTransferBuilderParams {
    return {
      payerFsp: this.options.payerFsp,
      payeeFsp: this.options.payeeFsp,
      transferId: this.options.transferId,
      amountComplex: {
        amount: this.options.amountComplex.amount,
        currency: this.options.amountComplex.currency,
      },
      date: this.options.date,
      expirySeconds: this.options.expirySeconds,
      transferState: state
    }
  }

  public toFulfil(state: 'COMMITTED' | 'RESERVED' = 'COMMITTED'): FulfilHandlerInput {
    const params = this.buildPutTransferParams(state)
    const putTransfer = buildMojaloopPutTransfer(params)
    const { headers, payload } = putTransfer
    const action = state === 'COMMITTED'
      ? Enum.Events.Event.Action.COMMIT
      : Enum.Events.Event.Action.RESERVE

    const message = {
      topic: this.options.harness.topicTransferFulfil.topicName,
      value: {
        metadata: { event: { type: Enum.Events.Event.Action.FULFIL, action } },
        content: {
          uriParams: { id: this.options.transferId },
          headers,
          payload
        }
      }
    }

    return {
      message,
      payload,
      headers,
      transferId: this.options.transferId,
      action,
      eventType: Enum.Events.Event.Action.FULFIL,
      kafkaTopic: message.topic,
      callerDfspId: headers['fspiop-source'],
      destinationDfspId: headers['fspiop-destination'],
      apiVersion: '1.1'
    }
  }

  public toAbort(): FulfilHandlerInput {
    const abortTransfer = buildMojaloopAbortTransfer({
      payerFsp: this.options.payerFsp,
      payeeFsp: this.options.payeeFsp,
      date: this.options.date,
    })
    const { headers, payload } = abortTransfer
    const action = Enum.Events.Event.Action.ABORT

    const message = {
      topic: this.options.harness.topicTransferFulfil.topicName,
      value: {
        metadata: { event: { type: Enum.Events.Event.Action.FULFIL, action } },
        content: {
          uriParams: { id: this.options.transferId },
          headers,
          payload
        }
      }
    }

    return {
      message,
      payload,
      headers,
      transferId: this.options.transferId,
      action,
      eventType: Enum.Events.Event.Action.FULFIL,
      kafkaTopic: message.topic,
      callerDfspId: headers['fspiop-source'],
      destinationDfspId: headers['fspiop-destination'],
      apiVersion: '1.1'
    }
  }

  /**
   * Build the fulfil message to be passed to the kafka fulfil handler.
   */
  public buildMessageFulfil(state: 'COMMITTED' | 'RESERVED') {
    const params: PutTransferBuilderParams = {
      payerFsp: this.options.payerFsp,
      payeeFsp: this.options.payeeFsp,
      transferId: this.options.transferId,
      amountComplex: {
        amount: this.options.amountComplex.amount,
        currency: this.options.amountComplex.currency,
      },
      date: this.options.date,
      expirySeconds: this.options.expirySeconds,
      transferState: state
    }
    const putTransfer = buildMojaloopPutTransfer(params)
    const messageKafka = buildMessageFulfil(
      this.options.harness, putTransfer, this.options.transferId
    )

    return messageKafka
  }

  public buildMessageAbort() {
    const putTransfer = buildMojaloopAbortTransfer({
      payerFsp: this.options.payerFsp,
      payeeFsp: this.options.payeeFsp,
      date: this.options.date,
    })
    const messageKafka = buildMessageAbort(
      this.options.harness, putTransfer, this.options.transferId
    )

    return messageKafka
  }

  public async fulfil(state: 'COMMITTED' | 'RESERVED' = 'COMMITTED'): Promise<this> {
    await this.options.transferHandler.fulfil(null, [this.buildMessageFulfil(state)])

    // Two messages for normal transfer.
    if (this.options.fx) {
      await this.options.harness.redpandaDrainSmart(this.expectedMessagesFulfil(), this.options.transferId)
      assert(this.options.linkedCommitRequestId)
      await this.options.harness.redpandaDrainSmart(1, this.options.linkedCommitRequestId)
      return this
    }

    await this.options.harness.redpandaDrainSmart(this.expectedMessagesFulfil(), this.options.transferId)

    return this
  }

  public async prepareAndFulfil(): Promise<this> {
    await this.prepare()
    await this.fulfil()

    return this
  }

  public async abort(): Promise<this> {
    await this.options.transferHandler.fulfil(null, [this.buildMessageAbort()])
    await this.options.harness.redpandaDrainSmart(this.expectedMessagesAbort(), this.options.transferId)

    return this
  }

  public expectedMessagesPrepare(): number {
    switch (this.options.harness.config.HANDLERS_TRANSFER_POSITION_FUSE) {
      case 'UNFUSE': return 2 // position-prepare + notification
      case 'FUSE': return 1  // notification
    }
  }

  public expectedMessagesFulfil(): number {
    switch (this.options.harness.config.HANDLERS_TRANSFER_POSITION_FUSE) {
      case 'UNFUSE': return 2 // position-prepare + notification
      case 'FUSE': return 1  // notification
    }
  }

  public expectedMessagesAbort(): number {
    switch (this.options.harness.config.HANDLERS_TRANSFER_POSITION_FUSE) {
      case 'UNFUSE': return 2
      case 'FUSE': return 1
    }
  }

  getOptions() {
    return {
      payerFsp: this.options.payerFsp,
      payeeFsp: this.options.payeeFsp,
      transferId: this.options.transferId,
      linkedCommitRequestId: this.options.linkedCommitRequestId,
      amountComplex: this.options.amountComplex,
      date: this.options.date,
      expirySeconds: this.options.expirySeconds,
      fx: this.options.fx,
    }
  }
}

export interface HubOptions {
  harness: Harness
  currencies: Array<string>
  settlementModels: Array<CreateSettlementModelPayload>
}

export class Hub {
  public constructor(private options: HubOptions) { }

  public async create(): Promise<this> {
    const payload: CreateHubPayload = {
      currencies: this.options.currencies,
      settlementModels: this.options.settlementModels,
    }

    await createHub(this.options.harness, payload)

    return this
  }

  public async settle(): Promise<this> {
    throw new Error('not implemented')
  }
}

export class HubBuilder {
  private harness!: Harness
  private currencies: Array<string> = []
  private settlementModels: Array<CreateSettlementModelPayload> = []

  deps(harness: Harness): this {
    this.harness = harness
    return this
  }

  // For now just defaults to multilateral net.
  currency(name: string): this {
    this.currencies.push(name)
    const model: CreateSettlementModelPayload = {
      name: `DEFERRED_MULTILATERAL_NET_${name}`,
      settlementGranularity: 'NET',
      settlementInterchange: 'MULTILATERAL',
      settlementDelay: 'DEFERRED',
      currency: name,
      requireLiquidityCheck: true,
      ledgerAccountType: 'POSITION',
      settlementAccountType: 'SETTLEMENT',
      autoPositionReset: true
    }
    this.settlementModels.push(model)

    return this
  }

  build(): Hub {
    assert(this.harness)
    assert.equal(this.currencies.length, this.settlementModels.length)

    const options: HubOptions = {
      harness: this.harness,
      currencies: this.currencies,
      settlementModels: this.settlementModels
    }

    return new Hub(options)
  }
}


export interface DfspOptions {
  harness: Harness,
  name: string,
  currencies: Array<string>,
  initialPostionsAndLimits: Array<{
    value: number,
    initialPosition: number
  }>,
  deposits: Array<number>
  isProxy: boolean
}

export class Dfsp {
  public constructor(private options: DfspOptions) { }

  public async create(): Promise<this> {
    await createDfsp(this.options.harness, this.getPayload())
    return this
  }

  public getPayload(): CreateDfspPayload {
    return {
      name: this.options.name,
      currencies: this.options.currencies,
      initialPostionsAndLimits: this.options.initialPostionsAndLimits,
      deposits: this.options.deposits,
      isProxy: this.options.isProxy
    }
  }

  public async getAccounts(): Promise<ParticipantService.GetAccountsResponseAccount[]> {
    const accounts = await getAccounts(this.options.name)
    return accounts
  }

  public async getPositionAccount(currency: string):
    Promise<ParticipantService.GetAccountsResponseAccount> {
    const accounts = await getAccounts(this.options.name, currency)
    if (!accounts) {
      throw new Error(`getPositionAccount - no accounts found for currency: ${currency}`)
    }
    const accountSettlement = accounts.find(acc => acc.ledgerAccountType === 'POSITION')
    if (!accountSettlement) {
      throw new Error(`getPositionAccount - no settlement account found for currency: ${currency}`)
    }

    return accountSettlement
  }

  public async getSettlementAccount(currency: string):
    Promise<ParticipantService.GetAccountsResponseAccount> {
    const accounts = await getAccounts(this.options.name, currency)
    if (!accounts) {
      throw new Error(`getSettlementAccount - no accounts found for currency: ${currency}`)
    }
    const accountSettlement = accounts.find(acc => acc.ledgerAccountType === 'SETTLEMENT')
    if (!accountSettlement) {
      throw new Error(`getSettlementAccount - no settlement account found for currency: ${currency}`)
    }

    return accountSettlement
  }

  public async disable(): Promise<void> {
    await this.options.harness.ledger.disableDfsp({ dfspId: this.options.name })
  }

  public async enable(): Promise<void> {
    await this.options.harness.ledger.enableDfsp({ dfspId: this.options.name })
  }

  public async positionAccountDisable(currency: string): Promise<void> {
    const account = await this.getPositionAccount(currency)
    await this.options.harness.ledger.disableDfspAccount({
      dfspId: this.options.name,
      accountId: account.id
    })
  }

  public async positionAccountEnable(currency: string): Promise<void> {
    const account = await this.getPositionAccount(currency)
    await this.options.harness.ledger.enableDfspAccount({
      dfspId: this.options.name,
      accountId: account.id
    })
  }
}

export class DfspBuilder {
  private harness!: Harness
  private _name!: string
  private currencies: Array<string> = []
  private _proxy: boolean = false
  private initialPostionsAndLimits: Array<{ initialPosition: number, value: number }> = []
  private deposits: Array<number> = []

  deps(harness: Harness): this {
    this.harness = harness
    return this
  }

  name(name: string): this {
    this._name = name
    return this
  }

  currency(name: string, initialPosition: number = 0, deposit: number = 10000): this {
    this.currencies.push(name)
    this.initialPostionsAndLimits.push({ initialPosition, value: deposit })
    this.deposits.push(deposit)

    return this
  }

  proxy(isProxy: boolean = true): this {
    this._proxy = isProxy
    return this
  }

  build(): Dfsp {
    assert(this.harness)

    const options: DfspOptions = {
      harness: this.harness,
      name: this._name,
      currencies: this.currencies,
      initialPostionsAndLimits: this.initialPostionsAndLimits,
      deposits: this.deposits,
      isProxy: this._proxy
    }

    return new Dfsp(options)
  }
}

export class PaymentBuilder {
  private harness!: Harness
  private transferHandler!: {
    prepare: (error: any, message: any) => Promise<any>
    fulfil: (error: any, message: any) => Promise<any>
  }
  private payerFsp!: string
  private payeeFsp!: string
  private _transferId!: string
  private _date: Date = new Date();
  private expirySeconds: number = 30;
  private _fx: boolean = false
  private _linkedCommitRequestId: string | undefined = undefined
  private amountComplex: {
    amount: string,
    currency: string
  } = { amount: '100.00', currency: 'USD' };

  deps(harness: Harness, transferHandler?: {
    prepare: (error: any, message: Array<any>) => Promise<any>,
    fulfil: (error: any, message: Array<any>) => Promise<any>,
  }): this {
    this.harness = harness
    if (transferHandler) {
      this.transferHandler = transferHandler
    } else {
      // Default to harness' messageBus.
      this.transferHandler = this.harness.messageBus
    }

    return this
  }

  parties(payerFsp: string, payeeFsp: string): this {
    this.payerFsp = payerFsp
    this.payeeFsp = payeeFsp

    return this
  }

  transferId(transferId: string): this {
    this._transferId = transferId

    return this
  }

  date(date: Date): this {
    this._date = date

    return this
  }

  expiry(seconds: number): this {
    this.expirySeconds = seconds;

    return this;
  }

  fx(linkedCommitRequestId: string): this {
    this._fx = true
    this._linkedCommitRequestId = linkedCommitRequestId

    return this
  }

  amount(amount: string, currency: string = 'USD') {
    this.amountComplex = {
      amount,
      currency
    }

    return this
  }

  build(): Payment {
    assert(this.harness)
    assert(this.transferHandler)
    assert(this.payerFsp)
    assert(this.payeeFsp)

    // Default the transfer id from the prng if not set.
    if (!this._transferId) {
      this._transferId = this.harness.prng.uuidv4()
    }

    const options: PaymentOptions = {
      harness: this.harness,
      transferHandler: this.transferHandler,
      payerFsp: this.payerFsp,
      payeeFsp: this.payeeFsp,
      transferId: this._transferId,
      amountComplex: this.amountComplex,
      date: this._date,
      expirySeconds: this.expirySeconds,
      fx: this._fx,
      linkedCommitRequestId: this._linkedCommitRequestId
    }

    return new Payment(options)
  }
}

export interface ForexOptions {
  harness: Harness,
  transferHandler: {
    prepare: (error: any, message: Array<any>) => Promise<void>
    fulfil: (error: any, message: Array<any>) => Promise<void>
  }
  commitRequestId: string,
  determiningTransferId: string,
  initiatingFsp: string,
  counterPartyFsp: string,
  amountType: 'SEND' | 'RECEIVE',
  sourceAmountComplex: { amount: string, currency: string }
  targetAmountComplex: { amount: string, currency: string }
  date: Date,
  expirySeconds: number
}

export class Forex {
  public constructor(private options: ForexOptions) { }

  public async prepare(): Promise<this> {
    await this.options.transferHandler.prepare(null, [this.buildMessagePrepare()])
    await this.options.harness.redpandaDrainSmart(this.expectedMessagesPrepare(), this.options.commitRequestId)

    return this
  }

  /**
   * Build the prepare message to be passed to the kafka prepare handler.
   * Public api so we can modify it to generate invalid messages.
   */
  public buildMessagePrepare() {
    const params: PostFxTransferBuilderParams = {
      commitRequestId: this.options.commitRequestId,
      determiningTransferId: this.options.determiningTransferId,
      initiatingFsp: this.options.initiatingFsp,
      counterPartyFsp: this.options.counterPartyFsp,
      amountType: this.options.amountType,
      sourceAmount: {
        amount: this.options.sourceAmountComplex.amount,
        currency: this.options.sourceAmountComplex.currency,
      },
      targetAmount: {
        amount: this.options.targetAmountComplex.amount,
        currency: this.options.targetAmountComplex.currency
      },
      condition: '8x04dj-RKEtfjStajaKXKJ5eL1mWm9iG2ltEKvEDOHc',
      date: this.options.date,
      expirySeconds: this.options.expirySeconds,
    }

    const messageApi = buildMojaloopPostFxTransfer(params)
    const messageKafka = buildMessagePrepareFx(
      this.options.harness, messageApi
    )

    return messageKafka
  }

  public async fulfil(): Promise<this> {
    await this.options.transferHandler.fulfil(null, [this.buildMessageFulfil()])
    await this.options.harness.redpandaDrainSmart(this.expectedMessagesFulfil(), this.options.commitRequestId)

    return this
  }

  public buildMessageFulfil() {
    const params: PutFxTransferBuilderParams = {
      initiatingFsp: this.options.initiatingFsp,
      counterPartyFsp: this.options.counterPartyFsp,
      fulfilment: 'uz0FAeutW6o8Mz7OmJh8ALX6mmsZCcIDOqtE01eo4uI',
      date: this.options.date,
      expirySeconds: this.options.expirySeconds,
      completedTimestamp: new Date(),
      conversionState: "RESERVED"
    }

    const messageApi = buildMojaloopPutFxTransfer(params)
    const messageKafka = buildMessageFulfilFx(
      this.options.harness,
      messageApi,
      this.options.commitRequestId
    )

    return messageKafka
  }

  public async prepareAndFulfil(): Promise<this> {
    await this.prepare()
    await this.fulfil()

    return this;
  }

  public async abort(): Promise<this> {
    const putTransfer = buildMojaloopAbortFxTransfer({
      initiatingFsp: this.options.initiatingFsp,
      counterPartyFsp: this.options.counterPartyFsp,
      date: this.options.date,
    })
    const messageKafka = buildMessageAbortFx(
      this.options.harness, putTransfer, this.options.commitRequestId,
    )
    await this.options.transferHandler.fulfil(null, [messageKafka])
    await this.options.harness.redpandaDrainSmart(this.expectedMessagesAbort(), this.options.commitRequestId)

    return this
  }

  private expectedMessagesPrepare(): number {
    switch (this.options.harness.config.HANDLERS_TRANSFER_POSITION_FUSE) {
      case 'UNFUSE': return 2 // position-prepare + notification
      case 'FUSE': return 1  // notification
    }
  }

  private expectedMessagesFulfil(): number {
    switch (this.options.harness.config.HANDLERS_TRANSFER_POSITION_FUSE) {
      case 'UNFUSE': return 2 // position-prepare + notification
      case 'FUSE': return 1  // notification
    }
  }

  private expectedMessagesAbort(): number {
    switch (this.options.harness.config.HANDLERS_TRANSFER_POSITION_FUSE) {
      case 'UNFUSE': return 2
      case 'FUSE': return 1
    }
  }
}

export class ForexBuilder {
  private harness!: Harness
  private transferHandler!: {
    prepare: (error: any, message: any) => Promise<any>
    fulfil: (error: any, message: any) => Promise<any>
  }

  deps(harness: Harness, transferHandler: {
    prepare: (error: any, message: any) => Promise<any>,
    fulfil: (error: any, message: any) => Promise<any>,
  }): this {
    this.harness = harness
    this.transferHandler = transferHandler

    return this
  }

  commitRequestId(commitRequestId: string) {
    assert(commitRequestId)
    this._commitRequestId = commitRequestId
    return this
  }

  determiningTransferId(determiningTransferId: string) {
    assert(determiningTransferId)
    this._determiningTransferId = determiningTransferId
    return this
  }

  parties(initiatingFsp: string, counterPartyFsp: string) {
    assert(initiatingFsp)
    assert(counterPartyFsp)

    this._initiatingFsp = initiatingFsp
    this._counterPartyFsp = counterPartyFsp

    return this
  }

  amountType(amountType: 'SEND' | 'RECEIVE') {
    assert(amountType)
    this._amountType = amountType;
    return this
  }

  amountSource(amount: string, currency: string = 'USD') {
    assert(amount)
    assert(currency)
    this._sourceAmountComplex = {
      amount,
      currency
    }

    return this
  }

  amountTarget(amount: string, currency: string = 'USD') {
    assert(amount)
    assert(currency)
    this._targetAmountComplex = {
      amount,
      currency
    }

    return this
  }

  date(date: Date) {
    assert(date)
    this._date = date
    return this
  }

  expiry(seconds: number): this {
    assert(seconds)
    this._expirySeconds = seconds;

    return this;
  }

  private _commitRequestId!: string
  private _determiningTransferId!: string
  private _initiatingFsp!: string
  private _counterPartyFsp!: string
  private _amountType: 'SEND' | 'RECEIVE' = 'SEND'
  private _sourceAmountComplex: {
    amount: string,
    currency: string
  } = { amount: '100.00', currency: 'USD' }
  private _targetAmountComplex: {
    amount: string,
    currency: string
  } = { amount: '100.00', currency: 'USD' }
  private _date: Date = new Date();
  private _expirySeconds: number = 30

  build(): Forex {
    assert(this.harness, 'harness is undefined, did you forget `.deps()`?')
    assert(this.transferHandler, 'transferHandler is undefined, did you forget `.deps()`?')
    assert(this._initiatingFsp)
    assert(this._counterPartyFsp)

    const options: ForexOptions = {
      harness: this.harness,
      transferHandler: this.transferHandler,
      commitRequestId: this._commitRequestId,
      determiningTransferId: this._determiningTransferId,
      initiatingFsp: this._initiatingFsp,
      counterPartyFsp: this._counterPartyFsp,
      amountType: this._amountType,
      sourceAmountComplex: this._sourceAmountComplex,
      targetAmountComplex: this._targetAmountComplex,
      date: this._date,
      expirySeconds: this._expirySeconds,
    }

    return new Forex(options)
  }
}

export interface PostTransferBuilderParams {
  payerFsp: string,
  payeeFsp: string,
  transferId: string,
  amountComplex: {
    amount: string,
    currency: string,
  }
  date: Date,
  expirySeconds: number
}

export interface PostFxTransferBuilderParams {
  /**
   * An end-to-end identifier for the confirmation request. 
   */
  commitRequestId: string,

  /**
   * The transaction ID of the transfer to which this currency
   * conversion relates, if the conversion is part of a transfer. If
   * the conversion is a bulk currency purchase, this field should be
   * omitted.
   */
  determiningTransferId: string,

  /**
   * Identifier for the FSP who is requesting a currency conversion.
   */
  initiatingFsp: string,

  /**
   * Identifier for the FXP who is performing the currency conversion.
   */
  counterPartyFsp: string,

  /**
   * Which leg to do the currency conversion on.
   */
  amountType: 'SEND' | 'RECEIVE',

  sourceAmount: {
    amount: string,
    currency: string,
  },
  targetAmount: {
    amount: string,
    currency: string,
  }
  condition: string
  date: Date
  expirySeconds: number
}

export interface MockQuoteILPResponse {
  quoteId: string,
  transactionId: string,
  transactionType: string,
  payerFsp: string,
  payeeFsp: string,
  transferId: string,
  amountComplex: {
    amount: string,
    currency: string,
  }
  expiration: string,
}

export interface TransferRequest {
  headers: Record<string, string>,
  payload: any,
}

export interface PutTransferBuilderParams {
  payerFsp: string,
  payeeFsp: string,
  transferId: string,
  date: Date,
  transferState: 'COMMITTED' | 'RESERVED',
  amountComplex: {
    amount: string,
    currency: string,
  }
  expirySeconds: number
}

export interface PutFxTransferBuilderParams {
  /**
   * Identifier for the FSP who is requesting a currency conversion.
   */
  initiatingFsp: string,

  /**
   * Identifier for the FXP who is performing the currency conversion.
   */
  counterPartyFsp: string,

  date: Date,
  expirySeconds: number


  /**
   * The fulfilment of the condition specified for the currency
   * conversion. Mandatory if the conversion has been executed
   * successfully.
   */
  fulfilment: string,

  /**
   * Time and date when the conversion was executed.
   */
  completedTimestamp: Date,

  /**
   * The current status of the conversion request.
   */
  conversionState: 'RECEIVED' | 'RESERVED' | 'COMMITTED' | 'ABORTED',
}

export interface AbortTransferBuilderParams {
  payerFsp: string,
  payeeFsp: string,
  date: Date,
}

export interface AbortFxTransferBuilderParams {
  /**
   * Identifier for the FSP who is requesting a currency conversion.
   */
  initiatingFsp: string,

  /**
   * Identifier for the FXP who is performing the currency conversion.
   */
  counterPartyFsp: string,

  date: Date,
}

export type QuoteIlpResponse = {
  fulfilment: string;
  ilpPacket: string;
  condition: string;
}

export function generateQuoteILPResponse(params: MockQuoteILPResponse): QuoteIlpResponse {
  // Build an imaginary Quote Request/Response to generate the ILP packet, fulfilment and condition.
  const quoteRequest = {
    quoteId: params.quoteId,
    transactionId: params.transactionId,
    transactionType: params.transactionType,
    payee: {
      partyIdInfo: {
        partyIdType: 'MSISDN',
        partyIdentifier: '12346',
        fspId: params.payeeFsp,
      },
    },
    payer: {
      partyIdInfo: {
        partyIdType: 'MSISDN',
        partyIdentifier: '78901',
        fspId: params.payerFsp,
      },
    },
    expiration: params.expiration
  }
  const quoteResponse = {
    transferAmount: {
      amount: params.amountComplex.amount,
      currency: params.amountComplex.currency
    },
    expiration: params.expiration,
  }

  const {
    fulfilment,
    ilpPacket,
    condition,
  } = ilpService.getQuoteResponseIlp(quoteRequest, quoteResponse)

  return {
    fulfilment, ilpPacket, condition
  }
}

/**
 * Helpers to build FSPIOP API messages.
 */

export function buildMojaloopPostTransfer(params: PostTransferBuilderParams): TransferRequest {
  const dateStr = params.date.toUTCString()
  const expiration = (new Date(params.date.getTime() + 5 * 1000 * params.expirySeconds)).toISOString()

  const headers = {
    Accept: 'application/vnd.interoperability.transfers+json;version=1.1',
    'Content-Type': 'application/vnd.interoperability.transfers+json;version=1.1',
    Date: dateStr,
    'fspiop-source': params.payerFsp,
    'fspiop-destination': params.payeeFsp,
    // not sure if we need this one
    Host: 'ml-api-adapter.local',
  }

  const mockQuoteResponse: MockQuoteILPResponse = {
    quoteId: '00001',
    transactionId: '00001',
    transactionType: 'unknown',
    payerFsp: params.payerFsp,
    payeeFsp: params.payeeFsp,
    transferId: params.transferId,
    amountComplex: {
      amount: params.amountComplex.amount,
      currency: params.amountComplex.currency,
    },
    expiration,
  }
  const { condition, ilpPacket } = generateQuoteILPResponse(mockQuoteResponse)

  const payload = {
    transferId: params.transferId,
    payerFsp: params.payerFsp,
    payeeFsp: params.payeeFsp,
    amount: {
      amount: params.amountComplex.amount,
      currency: params.amountComplex.currency,
    },
    ilpPacket,
    condition,
    expiration,
  }

  return {
    headers,
    payload
  }
}

export function buildMojaloopPostFxTransfer(params: PostFxTransferBuilderParams): TransferRequest {
  const dateStr = params.date.toUTCString()
  const expiration = (new Date(params.date.getTime() + 5 * 1000 * params.expirySeconds)).toISOString()

  const headers = {
    Accept: 'application/vnd.interoperability.transfers+json;version=1.1',
    'Content-Type': 'application/vnd.interoperability.transfers+json;version=1.1',
    Date: dateStr,
    'fspiop-source': params.initiatingFsp,
    'fspiop-destination': params.counterPartyFsp,
    Host: 'ml-api-adapter.local',
  }

  const payload = {
    commitRequestId: params.commitRequestId,
    determiningTransferId: params.determiningTransferId,
    initiatingFsp: params.initiatingFsp,
    counterPartyFsp: params.counterPartyFsp,
    amountType: params.amountType,
    sourceAmount: {
      amount: params.sourceAmount.amount,
      currency: params.sourceAmount.currency,
    },
    targetAmount: {
      amount: params.targetAmount.amount,
      currency: params.targetAmount.currency,
    },
    condition: params.condition,
    expiration
  }

  return {
    headers,
    payload
  }
}

export function buildMojaloopPutTransfer(params: PutTransferBuilderParams): TransferRequest {
  const expiration = (new Date(params.date.getTime() + 5 * 1000 * params.expirySeconds)).toISOString()

  const headers = {
    accept: 'application/vnd.interoperability.transfers+json;version=1.1',
    'content-type': 'application/vnd.interoperability.transfers+json;version=1.1',
    date: params.date.toUTCString(),
    'fspiop-destination': params.payerFsp,
    'fspiop-source': params.payeeFsp,
  }

  const mockQuoteResponse: MockQuoteILPResponse = {
    quoteId: '00001',
    transactionId: '00001',
    transactionType: 'unknown',
    payerFsp: params.payerFsp,
    payeeFsp: params.payeeFsp,
    transferId: params.transferId,
    amountComplex: {
      amount: params.amountComplex.amount,
      currency: params.amountComplex.currency,
    },
    expiration,
  }
  const { fulfilment } = generateQuoteILPResponse(mockQuoteResponse)

  const payload = {
    transferState: params.transferState,
    fulfilment,
    completedTimestamp: params.date.toISOString(),
  }

  return {
    headers,
    payload,
  }
}

export function buildMojaloopPutFxTransfer(params: PutFxTransferBuilderParams): TransferRequest {
  const expiration = (new Date(params.date.getTime() + 5 * 1000 * params.expirySeconds)).toISOString()

  const headers = {
    accept: 'application/vnd.interoperability.transfers+json;version=1.1',
    'content-type': 'application/vnd.interoperability.transfers+json;version=1.1',
    date: params.date.toUTCString(),
    'fspiop-destination': params.initiatingFsp,
    'fspiop-source': params.counterPartyFsp,
  }

  const payload = {
    conversionState: params.conversionState,
    fulfilment: params.fulfilment,
    completedTimestamp: params.date.toISOString(),
  }

  return {
    headers,
    payload,
  }
}

export function buildMojaloopAbortTransfer(params: AbortTransferBuilderParams): TransferRequest {
  const headers = {
    accept: 'application/vnd.interoperability.transfers+json;version=1.1',
    'content-type': 'application/vnd.interoperability.transfers+json;version=1.1',
    date: params.date.toUTCString(),
    'fspiop-destination': params.payerFsp,
    'fspiop-source': params.payeeFsp,
  }
  const payload = {
    transferState: 'ABORTED',
    // Ref: https://docs.mojaloop.io/api/fspiop/v1.1/api-definition.html#payee-errors-5-xxx
    errorInformation: {
      errorCode: '5100',
      errorDescription: 'Payer rejected the transfer'
    }
  }

  return {
    headers,
    payload,
  }
}

export function buildMojaloopAbortFxTransfer(params: AbortFxTransferBuilderParams): TransferRequest {
  const headers = {
    accept: 'application/vnd.interoperability.fxTransfers+json;version=2.0',
    'content-type': 'application/vnd.interoperability.fxTransfers+json;version=2.0',
    date: params.date.toUTCString(),
    'fspiop-destination': params.initiatingFsp,
    'fspiop-source': params.counterPartyFsp,
  }

  const payload = {
    errorInformation: {
      errorCode: '5100',
      errorDescription: 'FXP rejected the conversion'
    }
  }

  return {
    headers,
    payload,
  }
}

/**
 * Helpers to format the messages as if they were coming from ml-api-adapter.
 */
export const buildMessagePrepare = (harness: Harness, transfer: TransferRequest) => {
  const { headers, payload } = transfer
  return {
    topic: harness.topicTransferPrepare.topicName,
    value: {
      metadata: {
        event: {
          action: Enum.Events.Event.Action.PREPARE,
        }
      },
      content: {
        headers,
        payload,
      }
    }
  }
}

export const buildMessagePrepareFx = (harness: Harness, transfer: TransferRequest) => {
  const { headers, payload } = transfer
  return {
    topic: harness.topicTransferPrepare.topicName,
    value: {
      metadata: {
        event: {
          action: Enum.Events.Event.Action.FX_PREPARE,
        }
      },
      content: {
        headers,
        payload,
      }
    }
  }
}

export const buildMessageFulfil = (
  harness: Harness, transfer: TransferRequest, transferId: string
) => {
  const { headers, payload } = transfer
  return {
    topic: harness.topicTransferFulfil.topicName,
    value: {
      metadata: {
        event: {
          type: Enum.Events.Event.Action.FULFIL,
          action: Enum.Events.Event.Action.COMMIT,
        }
      },
      content: {
        uriParams: {
          id: transferId
        },
        headers,
        payload,
      }
    }
  }
}

export const buildMessageFulfilFx = (
  harness: Harness, transfer: TransferRequest, transferId: string
) => {
  const { headers, payload } = transfer
  return {
    topic: harness.topicTransferFulfil.topicName,
    value: {
      metadata: {
        event: {
          type: Enum.Events.Event.Type.FULFIL,
          action: Enum.Events.Event.Action.FX_RESERVE,
        }
      },
      content: {
        uriParams: {
          id: transferId
        },
        headers,
        payload,
      }
    }
  }
}

export const buildMessageAbort = (
  harness: Harness, transfer: TransferRequest, transferId: string
) => {
  const { headers, payload } = transfer
  return {
    topic: harness.topicTransferFulfil.topicName,
    value: {
      metadata: {
        event: {
          type: Enum.Events.Event.Action.FULFIL,
          action: Enum.Events.Event.Action.ABORT,
        }
      },
      content: {
        uriParams: {
          id: transferId
        },
        headers,
        payload,
      }
    }
  }
}

export const buildMessageAbortFx = (
  harness: Harness, transfer: TransferRequest, commitRequestId: string
) => {
  const { headers, payload } = transfer
  return {
    topic: harness.topicTransferFulfil.topicName,
    value: {
      metadata: {
        event: {
          type: Enum.Events.Event.Type.FULFIL,
          action: Enum.Events.Event.Action.FX_ABORT,
        }
      },
      content: {
        uriParams: {
          id: commitRequestId
        },
        headers,
        payload,
      }
    }
  }
}

export const buildMessageForwarded = (
  harness: Harness,
  transfer: { transferId: string, proxyId: string }
) => {
  const { transferId, proxyId } = transfer

  return {
    topic: harness.topicTransferPrepare.topicName,
    value: {
      metadata: {
        event: {
          type: Enum.Events.Event.Type.PREPARE,
          action: Enum.Events.Event.Action.FORWARDED
        }
      },
      content: {
        payload: {
          proxyId,
          transferId
        }
      }
    }
  }
}

export const buildMessageForwardedFx = (
  harness: Harness,
  fxTransfer: { commitRequestId: string, proxyId: string }
) => {
  const { commitRequestId, proxyId } = fxTransfer

  return {
    topic: harness.topicTransferPrepare.topicName,
    value: {
      metadata: {
        event: {
          type: Enum.Events.Event.Type.PREPARE,
          action: Enum.Events.Event.Action.FX_FORWARDED
        }
      },
      content: {
        payload: {
          proxyId,
          commitRequestId
        }
      }
    }
  }
}