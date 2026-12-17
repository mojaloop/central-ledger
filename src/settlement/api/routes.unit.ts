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

import { describe, it, before, after, beforeEach, afterEach, mock } from 'node:test'
import assert from 'node:assert'
import Setup from '../../shared/setup'
import RoutesAdmin from '../../api/routes'
import RoutesSettlement from './routes'
import Enums from '../models/lib/enums'
import SettlementWindows from '../domain/settlementWindow'
import Settlements from '../domain/settlement'

const EnumsMock: any = Enums
const SettlementWindowsMock: any = SettlementWindows
const SettlementsMock: any = Settlements

// The Settlement API on the server the API process builds (src/api/index.ts).
describe('settlement API routes on the API server', () => {
  let server: any

  before(async () => {
    server = await Setup.createServer(0, [RoutesAdmin, RoutesSettlement])
  })

  after(async () => {
    await server.stop()
  })

  beforeEach(() => {
    for (const id of Object.keys(EnumsMock)) {
      if (typeof EnumsMock[id] === 'function') mock.method(EnumsMock, id, async () => ({ OPEN: 'OPEN', ABORTED: 'ABORTED' }))
    }
  })

  afterEach(() => {
    mock.restoreAll()
  })

  it('answers GET /v2/settlementWindows with the windows found', async () => {
    const windows = [{ settlementWindowId: 1, state: 'OPEN' }]
    const getByParams = mock.method(SettlementWindowsMock, 'getByParams', async () => windows)

    const response = await server.inject({ method: 'GET', url: '/v2/settlementWindows?state=OPEN' })

    assert.equal(response.statusCode, 200, response.payload)
    assert.deepEqual(JSON.parse(response.payload), windows)
    assert.deepEqual(getByParams.mock.calls[0].arguments[1], { OPEN: 'OPEN', ABORTED: 'ABORTED' }, 'the window states are passed on')
  })

  it('answers PUT /v2/settlements/{id} with the aborted settlement', async () => {
    const abortById = mock.method(SettlementsMock, 'abortById', async () => ({ id: 7, state: 'ABORTED' }))

    const response = await server.inject({ method: 'PUT', url: '/v2/settlements/7', payload: { state: 'ABORTED', reason: 'test' } })

    assert.equal(response.statusCode, 200, response.payload)
    assert.deepEqual(abortById.mock.calls[0].arguments.slice(0, 2), ['7', { state: 'ABORTED', reason: 'test' }])
  })
})
