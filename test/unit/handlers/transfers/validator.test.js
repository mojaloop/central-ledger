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
 - Shashikant Hirugade <shirugade@mojaloop.io>
 --------------
 ******/

'use strict'

const Test = require('tapes')(require('tape'))
const Sinon = require('sinon')
const Participant = require('../../../../src/domain/participant')
const Transfer = require('../../../../src/domain/transfer')
const FxTransferModel = require('../../../../src/models/fxTransfer')
const FxTransferStateChangeModel = require('../../../../src/models/fxTransfer/stateChange')
const Validator = require('../../../../src/handlers/transfers/validator')
const CryptoConditions = require('../../../../src/cryptoConditions')
const Enum = require('@mojaloop/central-services-shared').Enum

let payload
let headers
let fxPayload
let fxHeaders
let determiningTransferCheckResult

Test('transfer validator', validatorTest => {
  let sandbox

  validatorTest.beforeEach(test => {
    payload = {
      transferId: 'b51ec534-ee48-4575-b6a9-ead2955b8999',
      payerFsp: 'dfsp1',
      payeeFsp: 'dfsp2',
      amount: {
        currency: 'USD',
        amount: '433.88'
      },
      ilpPacket: 'AYIBgQAAAAAAAASwNGxldmVsb25lLmRmc3AxLm1lci45T2RTOF81MDdqUUZERmZlakgyOVc4bXFmNEpLMHlGTFGCAUBQU0svMS4wCk5vbmNlOiB1SXlweUYzY3pYSXBFdzVVc05TYWh3CkVuY3J5cHRpb246IG5vbmUKUGF5bWVudC1JZDogMTMyMzZhM2ItOGZhOC00MTYzLTg0NDctNGMzZWQzZGE5OGE3CgpDb250ZW50LUxlbmd0aDogMTM1CkNvbnRlbnQtVHlwZTogYXBwbGljYXRpb24vanNvbgpTZW5kZXItSWRlbnRpZmllcjogOTI4MDYzOTEKCiJ7XCJmZWVcIjowLFwidHJhbnNmZXJDb2RlXCI6XCJpbnZvaWNlXCIsXCJkZWJpdE5hbWVcIjpcImFsaWNlIGNvb3BlclwiLFwiY3JlZGl0TmFtZVwiOlwibWVyIGNoYW50XCIsXCJkZWJpdElkZW50aWZpZXJcIjpcIjkyODA2MzkxXCJ9IgA',
      condition: 'YlK5TZyhflbXaDRPtR5zhCu8FrbgvrQwwmzuH0iQ0AI',
      expiration: new Date((new Date()).getTime() + (24 * 60 * 60 * 1000)), // tomorrow
      extensionList: {
        extension: [
          {
            key: 'key1',
            value: 'value1'
          },
          {
            key: 'key2',
            value: 'value2'
          }
        ]
      }
    }
    fxPayload = {
      commitRequestId: '88622a75-5bde-4da4-a6cc-f4cd23b268c4',
      determiningTransferId: 'c05c3f31-33b5-4e33-8bfd-7c3a2685fb6c',
      condition: 'YlK5TZyhflbXaDRPtR5zhCu8FrbgvrQwwmzuH0iQ0AI',
      expiration: new Date((new Date()).getTime() + (24 * 60 * 60 * 1000)), // tomorrow
      initiatingFsp: 'fx_dfsp1',
      counterPartyFsp: 'fx_dfsp2',
      sourceAmount: {
        currency: 'USD',
        amount: '433.88'
      },
      targetAmount: {
        currency: 'EUR',
        amount: '200.00'
      }
    }
    headers = {
      'fspiop-source': 'dfsp1',
      'fspiop-destination': 'dfsp2'
    }
    fxHeaders = {
      'fspiop-source': 'fx_dfsp1',
      'fspiop-destination': 'fx_dfsp2'
    }
    determiningTransferCheckResult = {
      participantCurrencyValidationList: [
        {
          participantName: 'dfsp1',
          currencyId: 'USD'
        },
        {
          participantName: 'dfsp2',
          currencyId: 'USD'
        }
      ]
    }
    sandbox = Sinon.createSandbox()
    sandbox.stub(Participant)
    sandbox.stub(CryptoConditions, 'validateCondition')
    sandbox.stub(Transfer, 'getTransferParticipant')
    sandbox.stub(FxTransferModel.fxTransfer, 'getFxTransferParticipant')
    sandbox.stub(FxTransferModel.fxTransfer, 'getAllDetailsByCommitRequestIdForProxiedFxTransfer')
    sandbox.stub(FxTransferStateChangeModel, 'getByCommitRequestId')
    test.end()
  })

  validatorTest.afterEach(test => {
    sandbox.restore()
    test.end()
  })

  validatorTest.test('validatePrepare should', validatePrepareTest => {
    validatePrepareTest.test('pass validation for valid payload', async (test) => {
      Participant.getByName.returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.returns(true)

      const { validationPassed } = await Validator.validatePrepare(payload, headers, false, determiningTransferCheckResult)
      test.equal(validationPassed, true)
      test.end()
    })

    validatePrepareTest.test('fail validation for no payload', async (test) => {
      const { validationPassed, reasons } = await Validator.validatePrepare(null)
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Transfer must be provided'])
      test.end()
    })

    validatePrepareTest.test('fail validation when FSPIOP-Source doesnt match Payer', async (test) => {
      const headersModified = { 'fspiop-source': 'dfsp2' }
      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headersModified, false, determiningTransferCheckResult)
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['FSPIOP-Source header should match Payer'])
      test.end()
    })

    validatePrepareTest.test('fail validation for invalid condition', async (test) => {
      Participant.getByName.returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.throws(new Error())

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, determiningTransferCheckResult)
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Condition validation failed'])
      test.end()
    })

    validatePrepareTest.test('fail validation for no condition', async (test) => {
      Participant.getByName.returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      payload.condition = null

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, determiningTransferCheckResult)
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Condition is required for a conditional transfer'])
      test.end()
    })

    validatePrepareTest.test('Fail validation for invalid expiration date', async (test) => {
      Participant.getByName.returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.returns(true)
      payload.expiration = '1971-11-24T08:38:08.699-04:00'

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, determiningTransferCheckResult)
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Expiration date 1971-11-24T12:38:08.699Z is already in the past'])
      test.end()
    })

    validatePrepareTest.test('fail validation for no expiration date', async (test) => {
      Participant.getByName.returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.returns(true)
      payload.expiration = null

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, determiningTransferCheckResult)
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Expiration is required for conditional transfer'])
      test.end()
    })

    validatePrepareTest.test('fail validation for invalid participant', async (test) => {
      Participant.getByName.withArgs('dfsp1').returns(Promise.resolve({ isActive: true }))
      Participant.getByName.withArgs('dfsp2').returns(Promise.resolve(null))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.returns(true)

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, determiningTransferCheckResult)
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Participant dfsp2 not found'])
      test.end()
    })

    validatePrepareTest.test('fail validation for inactive participant', async (test) => {
      Participant.getByName.withArgs('dfsp1').returns(Promise.resolve({ isActive: true }))
      Participant.getByName.withArgs('dfsp2').returns(Promise.resolve({ isActive: false }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.returns(true)

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, determiningTransferCheckResult)
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Participant dfsp2 is inactive'])
      test.end()
    })

    validatePrepareTest.test('fail validation for invalid account', async (test) => {
      Participant.getByName.withArgs('dfsp1').returns(Promise.resolve({ isActive: true }))
      Participant.getByName.withArgs('dfsp2').returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.withArgs('dfsp1', 'USD', Enum.Accounts.LedgerAccountType.POSITION).returns(Promise.resolve({ currencyIsActive: true }))
      Participant.getAccountByNameAndCurrency.withArgs('dfsp2', 'USD', Enum.Accounts.LedgerAccountType.POSITION).returns(Promise.resolve(null))
      CryptoConditions.validateCondition.returns(true)

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, determiningTransferCheckResult)
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Participant dfsp2 USD account not found'])
      test.end()
    })

    validatePrepareTest.test('fail validation for inactive account', async (test) => {
      Participant.getByName.withArgs('dfsp1').returns(Promise.resolve({ isActive: true }))
      Participant.getByName.withArgs('dfsp2').returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.withArgs('dfsp1', 'USD', Enum.Accounts.LedgerAccountType.POSITION).returns(Promise.resolve({ currencyIsActive: true }))
      Participant.getAccountByNameAndCurrency.withArgs('dfsp2', 'USD', Enum.Accounts.LedgerAccountType.POSITION).returns(Promise.resolve({ currencyIsActive: false }))
      CryptoConditions.validateCondition.returns(true)

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, determiningTransferCheckResult)
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Participant dfsp2 USD account is inactive'])
      test.end()
    })

    validatePrepareTest.test('pass validation for valid payload', async (test) => {
      Participant.getByName.returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.returns(true)
      payload.amount.amount = '123.12345'

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, determiningTransferCheckResult)
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Amount 123.12345 exceeds allowed scale of 4'])
      test.end()
    })

    validatePrepareTest.test('fail validation for same payer and payee', async (test) => {
      Participant.getByName.returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.returns(true)
      payload.payeeFsp = payload.payerFsp

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, determiningTransferCheckResult)
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Payer FSP and Payee FSP should be different, unless on-us tranfers are allowed by the Scheme'])
      test.end()
    })

    validatePrepareTest.test('pass validation for valid payload', async (test) => {
      Participant.getByName.returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.returns(true)
      payload.amount.amount = '123456789012345.6789'

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, determiningTransferCheckResult)
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Amount 123456789012345.6789 exceeds allowed precision of 18'])
      test.end()
    })

    validatePrepareTest.test('select variables based on prepare is fx', async (test) => {
      Participant.getByName.returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.returns(true)

      const { validationPassed } = await Validator.validatePrepare(fxPayload, fxHeaders, true, determiningTransferCheckResult)
      test.equal(validationPassed, true)
      test.ok(Participant.getByName.calledWith('fx_dfsp1'))
      test.ok(Participant.getByName.calledWith('fx_dfsp2'))
      test.end()
    })

    // A transfer whose id is the determiningTransferId of a conversion, as cyril reports it: the
    // conversion is on the watch list, and only the payee's account is checked.
    const NOT_CONVERSION_INITIATOR = 'Payer FSP should match the initiating FSP of the related FX Transfer'
    const NOT_CONVERSION_TARGET_CURRENCY = 'Transfer currency should match the target currency of the related FX Transfer'
    const linkedToConversion = () => ({
      determiningTransferExistsInWatchList: true,
      watchListRecords: [{ commitRequestId: fxPayload.commitRequestId }],
      participantCurrencyValidationList: [{ participantName: 'dfsp2', currencyId: 'USD' }]
    })
    const givenConversion = (conversion, transferStateId = Enum.Transfers.TransferInternalState.RECEIVED_FULFIL_DEPENDENT) => {
      FxTransferModel.fxTransfer.getAllDetailsByCommitRequestIdForProxiedFxTransfer
        .withArgs(fxPayload.commitRequestId).resolves(conversion)
      FxTransferStateChangeModel.getByCommitRequestId
        .withArgs(fxPayload.commitRequestId).resolves({ transferStateId })
    }
    // The payer is in another scheme and reached through proxyId, as calculateProxyObligation reports it.
    const payerBehindProxy = (proxyId) => ({
      isInitiatingFspProxy: true,
      isCounterPartyFspProxy: false,
      initiatingFspProxyOrParticipantId: { inScheme: false, proxyId, name: payload.payerFsp },
      counterPartyFspProxyOrParticipantId: { inScheme: true, proxyId: null, name: payload.payeeFsp }
    })

    validatePrepareTest.test('pass validation for a determining transfer prepared by the payer that requested the conversion', async (test) => {
      Participant.getByName.returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.returns(true)
      givenConversion({ initiatingFspName: 'dfsp1', externalInitiatingFspName: null, counterPartyFspName: 'fxp1', targetCurrency: 'USD' })

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, linkedToConversion())
      test.equal(validationPassed, true)
      test.deepEqual(reasons, [])
      test.end()
    })

    validatePrepareTest.test('pass validation for a determining transfer prepared through a proxy by the payer that requested the conversion', async (test) => {
      Participant.getByName.returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.returns(true)
      payload.payerFsp = 'external_dfsp1'
      givenConversion({ initiatingFspName: 'proxy1', externalInitiatingFspName: 'external_dfsp1', counterPartyFspName: 'fxp1', targetCurrency: 'USD' })
      // As the payer's proxy forwards it: FSPIOP-Source is the payer, FSPIOP-Proxy is the proxy.
      const proxyHeaders = { 'fspiop-source': 'external_dfsp1', 'fspiop-proxy': 'proxy1' }

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, proxyHeaders, false, linkedToConversion(), payerBehindProxy('proxy1'))
      test.equal(validationPassed, true)
      test.deepEqual(reasons, [])
      test.end()
    })

    validatePrepareTest.test('fail validation for a determining transfer prepared by a payer that did not request the conversion', async (test) => {
      Participant.getByName.returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.returns(true)
      givenConversion({ initiatingFspName: 'dfsp3', externalInitiatingFspName: null, counterPartyFspName: 'fxp1' })

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, linkedToConversion())
      test.equal(validationPassed, false)
      test.deepEqual(reasons, [NOT_CONVERSION_INITIATOR])
      test.ok(FxTransferStateChangeModel.getByCommitRequestId.notCalled, 'the state of the conversion is not read')
      test.end()
    })

    validatePrepareTest.test('fail validation for a determining transfer prepared by the FXP of the conversion', async (test) => {
      Participant.getByName.returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.returns(true)
      payload.payerFsp = 'fxp1'
      headers['fspiop-source'] = 'fxp1'
      givenConversion({ initiatingFspName: 'dfsp1', externalInitiatingFspName: null, counterPartyFspName: 'fxp1' })

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, linkedToConversion())
      test.equal(validationPassed, false)
      test.deepEqual(reasons, [NOT_CONVERSION_INITIATOR])
      test.end()
    })

    validatePrepareTest.test('fail validation for a determining transfer when its conversion is not found', async (test) => {
      Participant.getByName.returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.returns(true)
      givenConversion(undefined)

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, linkedToConversion())
      test.equal(validationPassed, false)
      test.deepEqual(reasons, [NOT_CONVERSION_INITIATOR])
      test.end()
    })

    validatePrepareTest.test('fail validation for a determining transfer prepared through the same proxy by another DFSP', async (test) => {
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      payload.payerFsp = 'external_dfsp2'
      givenConversion({ initiatingFspName: 'proxy1', externalInitiatingFspName: 'external_dfsp1', counterPartyFspName: 'fxp1' })

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, linkedToConversion(), payerBehindProxy('proxy1'))
      test.equal(validationPassed, false)
      test.deepEqual(reasons, [NOT_CONVERSION_INITIATOR])
      test.end()
    })

    validatePrepareTest.test('fail validation for a determining transfer prepared by a proxy for a conversion requested by a DFSP behind it', async (test) => {
      Participant.getByName.returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.returns(true)
      payload.payerFsp = 'proxy1'
      headers['fspiop-source'] = 'proxy1'
      givenConversion({ initiatingFspName: 'proxy1', externalInitiatingFspName: 'external_dfsp1', counterPartyFspName: 'fxp1' })

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, linkedToConversion())
      test.equal(validationPassed, false)
      test.deepEqual(reasons, [NOT_CONVERSION_INITIATOR])
      test.end()
    })

    validatePrepareTest.test('fail validation for a determining transfer in another currency than the target currency of its conversion', async (test) => {
      Participant.getByName.returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.returns(true)
      givenConversion({ initiatingFspName: 'dfsp1', externalInitiatingFspName: null, counterPartyFspName: 'fxp1', targetCurrency: 'EUR' })

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, linkedToConversion())
      test.equal(validationPassed, false)
      test.deepEqual(reasons, [NOT_CONVERSION_TARGET_CURRENCY])
      test.ok(FxTransferStateChangeModel.getByCommitRequestId.notCalled, 'the state of the conversion is not read')
      test.end()
    })

    validatePrepareTest.test('fail validation for a determining transfer when its conversion is not fulfilled', async (test) => {
      Participant.getByName.returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.returns(true)
      givenConversion(
        { initiatingFspName: 'dfsp1', externalInitiatingFspName: null, counterPartyFspName: 'fxp1', targetCurrency: 'USD' },
        Enum.Transfers.TransferInternalState.RESERVED
      )

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, linkedToConversion())
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Related FX Transfer is not fulfilled'])
      test.end()
    })

    // A party in another scheme: the proxy cache result as calculateProxyObligation returns it
    const proxyObligationFor = ({ initiatingProxy = null, counterPartyProxy = null } = {}) => ({
      isInitiatingFspProxy: !!initiatingProxy,
      isCounterPartyFspProxy: !!counterPartyProxy,
      initiatingFspProxyOrParticipantId: { inScheme: !initiatingProxy, proxyId: initiatingProxy },
      counterPartyFspProxyOrParticipantId: { inScheme: !counterPartyProxy, proxyId: counterPartyProxy }
    })

    const allValid = () => {
      Participant.getByName.returns(Promise.resolve({ isActive: true }))
      Participant.getAccountByNameAndCurrency.returns(Promise.resolve({ currencyIsActive: true }))
      CryptoConditions.validateCondition.returns(true)
    }

    validatePrepareTest.test('pass validation for a payer in another scheme sent through its proxy', async (test) => {
      allValid()
      payload.payerFsp = 'externalPayer'
      const proxyHeaders = { 'fspiop-source': 'externalPayer', 'fspiop-proxy': 'proxyA' }

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, proxyHeaders, false, determiningTransferCheckResult, proxyObligationFor({ initiatingProxy: 'proxyA' }))
      test.equal(validationPassed, true)
      test.deepEqual(reasons, [])
      test.ok(Participant.getByName.calledWith('proxyA'), 'checks the proxy participant')
      test.notOk(Participant.getByName.calledWith('externalPayer'), 'does not look up the external payer as a participant')
      test.end()
    })

    validatePrepareTest.test('pass validation for a payer in another scheme when the proxy header differs only in case', async (test) => {
      allValid()
      payload.payerFsp = 'externalPayer'
      const proxyHeaders = { 'fspiop-source': 'externalPayer', 'fspiop-proxy': 'PROXYA' }

      const { validationPassed } = await Validator.validatePrepare(payload, proxyHeaders, false, determiningTransferCheckResult, proxyObligationFor({ initiatingProxy: 'proxyA' }))
      test.equal(validationPassed, true)
      test.end()
    })

    validatePrepareTest.test('fail validation for a payer in another scheme without FSPIOP-Proxy', async (test) => {
      allValid()
      payload.payerFsp = 'externalPayer'

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, { 'fspiop-source': 'dfsp2' }, false, determiningTransferCheckResult, proxyObligationFor({ initiatingProxy: 'proxyA' }))
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['FSPIOP-Proxy header should match the payer proxy'])
      test.end()
    })

    validatePrepareTest.test('fail validation for a payer in another scheme when FSPIOP-Proxy is another participant', async (test) => {
      allValid()
      payload.payerFsp = 'externalPayer'
      const proxyHeaders = { 'fspiop-source': 'externalPayer', 'fspiop-proxy': 'dfsp2' }

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, proxyHeaders, false, determiningTransferCheckResult, proxyObligationFor({ initiatingProxy: 'proxyA' }))
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['FSPIOP-Proxy header should match the payer proxy'])
      test.end()
    })

    validatePrepareTest.test('fail validation for a payer in another scheme when FSPIOP-Source is not the payer', async (test) => {
      allValid()
      payload.payerFsp = 'externalPayer'
      const proxyHeaders = { 'fspiop-source': 'proxyA', 'fspiop-proxy': 'proxyA' }

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, proxyHeaders, false, determiningTransferCheckResult, proxyObligationFor({ initiatingProxy: 'proxyA' }))
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['FSPIOP-Source header should match Payer'])
      test.end()
    })

    validatePrepareTest.test('fail validation when the proxy of a payer in another scheme is inactive', async (test) => {
      allValid()
      Participant.getByName.withArgs('proxyA').returns(Promise.resolve({ isActive: false }))
      payload.payerFsp = 'externalPayer'
      const proxyHeaders = { 'fspiop-source': 'externalPayer', 'fspiop-proxy': 'proxyA' }

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, proxyHeaders, false, determiningTransferCheckResult, proxyObligationFor({ initiatingProxy: 'proxyA' }))
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Participant proxyA is inactive'])
      test.end()
    })

    validatePrepareTest.test('pass validation for a payee in another scheme when the payer sends its own prepare', async (test) => {
      allValid()
      payload.payeeFsp = 'externalPayee'

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, determiningTransferCheckResult, proxyObligationFor({ counterPartyProxy: 'proxyB' }))
      test.equal(validationPassed, true)
      test.deepEqual(reasons, [])
      test.ok(Participant.getByName.calledWith('dfsp1'), 'checks the payer')
      test.ok(Participant.getByName.calledWith('proxyB'), 'checks the payee proxy')
      test.end()
    })

    validatePrepareTest.test('fail validation for a payee in another scheme when FSPIOP-Source is not the payer', async (test) => {
      allValid()
      payload.payeeFsp = 'externalPayee'

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, { 'fspiop-source': 'dfsp2' }, false, determiningTransferCheckResult, proxyObligationFor({ counterPartyProxy: 'proxyB' }))
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['FSPIOP-Source header should match Payer'])
      test.end()
    })

    validatePrepareTest.test('fail validation for a payer in this scheme when the prepare carries FSPIOP-Proxy', async (test) => {
      allValid()
      payload.payeeFsp = 'externalPayee'
      const proxyHeaders = { 'fspiop-source': 'dfsp1', 'fspiop-proxy': 'proxyB' }

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, proxyHeaders, false, determiningTransferCheckResult, proxyObligationFor({ counterPartyProxy: 'proxyB' }))
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['FSPIOP-Proxy is not allowed for a payer in this scheme'])
      test.end()
    })

    validatePrepareTest.test('fail validation for a payer and payee in this scheme when the prepare carries FSPIOP-Proxy', async (test) => {
      allValid()
      const proxyHeaders = { 'fspiop-source': 'dfsp1', 'fspiop-proxy': 'proxyA' }

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, proxyHeaders, false, determiningTransferCheckResult, proxyObligationFor({}))
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['FSPIOP-Proxy is not allowed for a payer in this scheme'])
      test.end()
    })

    validatePrepareTest.test('fail validation for a payee in another scheme when the payer is inactive', async (test) => {
      allValid()
      Participant.getByName.withArgs('dfsp1').returns(Promise.resolve({ isActive: false }))
      payload.payeeFsp = 'externalPayee'

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, determiningTransferCheckResult, proxyObligationFor({ counterPartyProxy: 'proxyB' }))
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Participant dfsp1 is inactive'])
      test.end()
    })

    validatePrepareTest.test('fail validation for a payer in another scheme when the payee is inactive', async (test) => {
      allValid()
      Participant.getByName.withArgs('dfsp2').returns(Promise.resolve({ isActive: false }))
      payload.payerFsp = 'externalPayer'
      const proxyHeaders = { 'fspiop-source': 'externalPayer', 'fspiop-proxy': 'proxyA' }

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, proxyHeaders, false, determiningTransferCheckResult, proxyObligationFor({ initiatingProxy: 'proxyA' }))
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Participant dfsp2 is inactive'])
      test.end()
    })

    validatePrepareTest.test('fail validation for a payee in another scheme with an expiration in the past', async (test) => {
      allValid()
      payload.payeeFsp = 'externalPayee'
      payload.expiration = '1971-11-24T08:38:08.699-04:00'

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, headers, false, determiningTransferCheckResult, proxyObligationFor({ counterPartyProxy: 'proxyB' }))
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Expiration date 1971-11-24T12:38:08.699Z is already in the past'])
      test.end()
    })

    validatePrepareTest.test('fail validation for a payer in another scheme with an amount above the allowed scale', async (test) => {
      allValid()
      payload.payerFsp = 'externalPayer'
      payload.amount.amount = '123.12345'
      const proxyHeaders = { 'fspiop-source': 'externalPayer', 'fspiop-proxy': 'proxyA' }

      const { validationPassed, reasons } = await Validator.validatePrepare(payload, proxyHeaders, false, determiningTransferCheckResult, proxyObligationFor({ initiatingProxy: 'proxyA' }))
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Amount 123.12345 exceeds allowed scale of 4'])
      test.end()
    })

    validatePrepareTest.test('pass fx validation for an initiating FSP in another scheme sent through its proxy', async (test) => {
      allValid()
      fxPayload.initiatingFsp = 'externalFsp'
      const proxyHeaders = { 'fspiop-source': 'externalFsp', 'fspiop-proxy': 'proxyA' }

      const { validationPassed, reasons } = await Validator.validatePrepare(fxPayload, proxyHeaders, true, determiningTransferCheckResult, proxyObligationFor({ initiatingProxy: 'proxyA' }))
      test.equal(validationPassed, true)
      test.deepEqual(reasons, [])
      test.end()
    })

    validatePrepareTest.test('fail fx validation for an initiating FSP in another scheme without FSPIOP-Proxy', async (test) => {
      allValid()
      fxPayload.initiatingFsp = 'externalFsp'

      const { validationPassed, reasons } = await Validator.validatePrepare(fxPayload, { 'fspiop-source': 'fx_dfsp2' }, true, determiningTransferCheckResult, proxyObligationFor({ initiatingProxy: 'proxyA' }))
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['FSPIOP-Proxy header should match the payer proxy'])
      test.end()
    })

    validatePrepareTest.test('fail fx validation for an initiating FSP in this scheme when the prepare carries FSPIOP-Proxy', async (test) => {
      allValid()
      fxPayload.counterPartyFsp = 'externalFxp'
      const proxyHeaders = { 'fspiop-source': 'fx_dfsp1', 'fspiop-proxy': 'proxyB' }

      const { validationPassed, reasons } = await Validator.validatePrepare(fxPayload, proxyHeaders, true, determiningTransferCheckResult, proxyObligationFor({ counterPartyProxy: 'proxyB' }))
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['FSPIOP-Proxy is not allowed for a payer in this scheme'])
      test.end()
    })

    validatePrepareTest.test('fail fx validation for an FXP in another scheme when FSPIOP-Source is not the initiating FSP', async (test) => {
      allValid()
      fxPayload.counterPartyFsp = 'externalFxp'

      const { validationPassed, reasons } = await Validator.validatePrepare(fxPayload, { 'fspiop-source': 'fx_dfsp2' }, true, determiningTransferCheckResult, proxyObligationFor({ counterPartyProxy: 'proxyB' }))
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['FSPIOP-Source header should match Payer'])
      test.end()
    })

    validatePrepareTest.end()
  })

  validatorTest.test('validateById should', validateByIdTest => {
    validateByIdTest.test('pass validation for valid payload', async (test) => {
      Participant.getById.returns(Promise.resolve({}))
      CryptoConditions.validateCondition.returns(true)

      const { validationPassed } = await Validator.validateById(payload)
      test.equal(validationPassed, true)
      test.end()
    })

    validateByIdTest.test('fail validation for no payload', async (test) => {
      const { validationPassed, reasons } = await Validator.validateById(null)
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Transfer must be provided'])
      test.end()
    })

    validateByIdTest.test('fail validation for invalid participant', async (test) => {
      Participant.getById.withArgs('dfsp1').returns(Promise.resolve({}))
      Participant.getById.withArgs('dfsp2').returns(Promise.resolve(null))
      CryptoConditions.validateCondition.returns(true)

      const { validationPassed, reasons } = await Validator.validateById(payload)
      test.equal(validationPassed, false)
      test.deepEqual(reasons, ['Participant dfsp2 not found'])
      test.end()
    })

    validateByIdTest.end()
  })

  validatorTest.test('validateFulfilCondition should', validateFulfilConditionTest => {
    validateFulfilConditionTest.test('validated fulfilment against condition', async (test) => {
      const fulfilment = 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEF-'
      const condition = 'aAGyvOxOr4yvZo3TalJwvhdWelZp5JNC0MRqwK4DXQI'
      const result = Validator.validateFulfilCondition(fulfilment, condition)
      test.ok(result)
      test.end()
    })

    validateFulfilConditionTest.test('fail when preimage is less than 32 chars', async (test) => {
      try {
        Validator.validateFulfilCondition(1, 1)
        test.fail('Error not thrown!')
      } catch (err) {
        test.pass('Error thrown')
      }
      test.end()
    })

    validateFulfilConditionTest.end()
  })

  validatorTest.test('validateParticipantTransferId should', validateParticipantTransferIdTest => {
    validateParticipantTransferIdTest.test('validate the transfer id belongs to the requesting fsp', async (test) => {
      const participantName = 'fsp1'
      const transferId = '88416f4c-68a3-4819-b8e0-c23b27267cd5'
      Transfer.getTransferParticipant.withArgs(participantName, transferId).returns(Promise.resolve([1]))

      const result = await Validator.validateParticipantTransferId(participantName, transferId)
      test.equal(result, true, 'results match')
      test.end()
    })

    validateParticipantTransferIdTest.test('validate the transfer id belongs to the requesting fsp return false for no match', async (test) => {
      const participantName = 'fsp1'
      const transferId = '88416f4c-68a3-4819-b8e0-c23b27267cd5'
      const ledgerAccountTypeId = 1
      Transfer.getTransferParticipant.withArgs(participantName, ledgerAccountTypeId, transferId).returns(Promise.resolve([]))

      const result = await Validator.validateParticipantTransferId(participantName, transferId)
      test.equal(result, false, 'results match')
      test.end()
    })

    validateParticipantTransferIdTest.end()
  })

  validatorTest.test('validateParticipantForCommitRequestId should', validateParticipantForCommitRequestIdTest => {
    validateParticipantForCommitRequestIdTest.test('validate the CommitRequestId belongs to the requesting fsp', async (test) => {
      const participantName = 'fsp1'
      const commitRequestId = '88416f4c-68a3-4819-b8e0-c23b27267cd5'
      FxTransferModel.fxTransfer.getFxTransferParticipant.withArgs(participantName, commitRequestId).returns(Promise.resolve([1]))

      const result = await Validator.validateParticipantForCommitRequestId(participantName, commitRequestId)
      test.equal(result, true, 'results match')
      test.end()
    })

    validateParticipantForCommitRequestIdTest.test('validate the CommitRequestId belongs to the requesting fsp return false for no match', async (test) => {
      const participantName = 'fsp1'
      const commitRequestId = '88416f4c-68a3-4819-b8e0-c23b27267cd5'
      FxTransferModel.fxTransfer.getFxTransferParticipant.withArgs(participantName, commitRequestId).returns(Promise.resolve([]))

      const result = await Validator.validateParticipantForCommitRequestId(participantName, commitRequestId)
      test.equal(result, false, 'results match')
      test.end()
    })

    validateParticipantForCommitRequestIdTest.end()
  })

  validatorTest.end()
})
