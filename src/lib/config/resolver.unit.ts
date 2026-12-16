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

import { describe, it } from 'node:test'
import assert from 'node:assert'
import { loadConfigRaw, makeConfig, parseAndValidateConfig, resolveConfig } from './resolver'

/**
 * A private copy of the raw config, for the tests that add or remove keys. loadConfigRaw() returns
 * the object that require() caches for the config file, so changing it directly would change every
 * config loaded later in the same process.
 */
const copyConfigRaw = (): any => structuredClone(loadConfigRaw())

describe('lib/config/resolver', () => {
  it('loads the config', () => {
    const config = makeConfig()
    assert.ok(config)
  })

  it('reads the settlement window close delay', () => {
    const resolved = resolveConfig(loadConfigRaw())

    // What config/default.json ships.
    assert.equal(resolved.WINDOW_AGGREGATION_CLOSE_DELAY_MS, 30000)
  })

  it('closes settlement windows without a delay when WINDOW_AGGREGATION.CLOSE_DELAY_MS is not set', () => {
    // Arrange
    const raw = copyConfigRaw()
    delete raw.WINDOW_AGGREGATION.CLOSE_DELAY_MS

    // Act
    const resolved = resolveConfig(raw)

    // Assert
    assert.equal(resolved.WINDOW_AGGREGATION_CLOSE_DELAY_MS, 0)
    assert.doesNotThrow(() => parseAndValidateConfig(resolved))
  })

  it('reads the settlement deadlock retry settings', () => {
    // Arrange
    const raw = copyConfigRaw()
    raw.DEADLOCK = { RETRIES: 5, RETRY_DELAY_MS: 10 }

    // Act
    const resolved = resolveConfig(raw)

    // Assert
    assert.equal(resolved.SETTLEMENT_DEADLOCK_RETRIES, 5)
    assert.equal(resolved.SETTLEMENT_DEADLOCK_RETRY_DELAY_MS, 10)
  })

  it('defaults the settlement deadlock retries when DEADLOCK.RETRIES is not set', () => {
    // Arrange
    const raw = copyConfigRaw()
    raw.DEADLOCK = { RETRY_DELAY_MS: 10 }

    // Act
    const resolved = resolveConfig(raw)

    // Assert
    assert.equal(resolved.SETTLEMENT_DEADLOCK_RETRIES, 3)
    assert.equal(resolved.SETTLEMENT_DEADLOCK_RETRY_DELAY_MS, 10)
  })

  it('defaults the settlement deadlock retry delay when DEADLOCK.RETRY_DELAY_MS is not set', () => {
    // Arrange
    const raw = copyConfigRaw()
    raw.DEADLOCK = { RETRIES: 5 }

    // Act
    const resolved = resolveConfig(raw)

    // Assert
    assert.equal(resolved.SETTLEMENT_DEADLOCK_RETRIES, 5)
    assert.equal(resolved.SETTLEMENT_DEADLOCK_RETRY_DELAY_MS, 50)
  })

  it('defaults both settlement deadlock retry settings when a config file has no DEADLOCK block', () => {
    // Arrange
    const raw = copyConfigRaw()
    delete raw.DEADLOCK

    // Act
    const resolved = resolveConfig(raw)

    // Assert
    assert.equal(resolved.SETTLEMENT_DEADLOCK_RETRIES, 3)
    assert.equal(resolved.SETTLEMENT_DEADLOCK_RETRY_DELAY_MS, 50)
    assert.doesNotThrow(() => parseAndValidateConfig(resolved))
  })

  it('reads the forwarded transfer max attempts', () => {
    // Arrange
    const raw = copyConfigRaw()
    raw.HANDLERS.TIMEOUT.FORWARDED_MAX_ATTEMPTS = 5

    // Act
    const resolved = resolveConfig(raw)

    // Assert
    assert.equal(resolved.HANDLERS_TIMEOUT_FORWARDED_MAX_ATTEMPTS, 5)
  })

  it('defaults the forwarded transfer max attempts to 3 when HANDLERS.TIMEOUT.FORWARDED_MAX_ATTEMPTS is not set', () => {
    // Arrange
    const raw = copyConfigRaw()
    delete raw.HANDLERS.TIMEOUT.FORWARDED_MAX_ATTEMPTS

    // Act
    const resolved = resolveConfig(raw)

    // Assert
    assert.equal(resolved.HANDLERS_TIMEOUT_FORWARDED_MAX_ATTEMPTS, 3)
    assert.doesNotThrow(() => parseAndValidateConfig(resolved))
  })

  it('throws if HANDLERS.TIMEOUT.FORWARDED_MAX_ATTEMPTS is not a number', () => {
    // Arrange
    const raw = copyConfigRaw()
    raw.HANDLERS.TIMEOUT.FORWARDED_MAX_ATTEMPTS = 'three'

    // Act & Assert
    assert.throws(() => parseAndValidateConfig(resolveConfig(raw)))
  })

  it('passes DATABASE.ADDITIONAL_CONNECTION_OPTIONS to the database connection', () => {
    // Arrange
    const raw = copyConfigRaw()
    raw.DATABASE.ADDITIONAL_CONNECTION_OPTIONS = { ssl: { rejectUnauthorized: true, ca: 'test-ca' } }

    // Act
    const resolved = resolveConfig(raw)

    // Assert
    assert.deepEqual(resolved.DATABASE?.connection?.ssl, { rejectUnauthorized: true, ca: 'test-ca' })
    assert.equal(resolved.DATABASE?.connection?.host, raw.DATABASE.HOST)
    assert.doesNotThrow(() => parseAndValidateConfig(resolved))
  })

  it('connects with only the standard options when DATABASE.ADDITIONAL_CONNECTION_OPTIONS is not set', () => {
    // Arrange
    const raw = copyConfigRaw()
    delete raw.DATABASE.ADDITIONAL_CONNECTION_OPTIONS

    // Act
    const resolved = resolveConfig(raw)

    // Assert
    assert.deepEqual(Object.keys(resolved.DATABASE?.connection ?? {}).sort(), ['database', 'host', 'password', 'port', 'user'])
    assert.doesNotThrow(() => parseAndValidateConfig(resolved))
  })

  it('throws if DATABASE.ADDITIONAL_CONNECTION_OPTIONS is not an object', () => {
    // Arrange
    const raw = copyConfigRaw()
    raw.DATABASE.ADDITIONAL_CONNECTION_OPTIONS = 'ssl'

    // Act & Assert
    assert.throws(() => parseAndValidateConfig(resolveConfig(raw)))
  })

  it('throws if LEDGER !== LEGACY', () => {
    // Arrange
    const resolved = resolveConfig(loadConfigRaw())

    // Act
    resolved.LEDGER = 'LOCKSTEP'

    // Assert
    assert.throws(() => parseAndValidateConfig(resolved))
  })

  it('throws if EXPERIMENTAL.PROVISIONING is enabled', () => {
    // Arrange
    const resolved = resolveConfig(loadConfigRaw())

    // Act
    resolved.EXPERIMENTAL = {
      PROVISIONING: {
        enabled: true,
        currencies: ['USD'],
        hubAlertEmailAddress: 'test@email.com'
      }
    }

    // Assert
    assert.throws(() => parseAndValidateConfig(resolved))
  })
})