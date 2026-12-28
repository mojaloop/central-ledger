/*****
 License
 --------------
 Copyright © 2020-2025 Mojaloop Foundation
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

 * Lewis Daly <lewis@vesselstech.com>
 --------------
 ******/
'use strict'

const { statusEnum, serviceName } = require('@mojaloop/central-services-shared').HealthCheck.HealthCheckEnums
const Logger = require('../../shared/logger').logger
const Consumer = require('@mojaloop/central-services-stream').Util.Consumer
const ProxyCache = require('../proxyCache')
const MigrationLockModel = require('../../models/misc/migrationLock')

// Timeout for the broker metadata lookup in the health check.
const METADATA_TIMEOUT_MS = 5000

/**
 * @function isConsumerHealthy
 *
 * @description
 *   Checks that a consumer is connected, polling, and subscribed to topics that exist in the
 *   broker metadata. These are the checks consumer.isHealthy() performs, without its partition
 *   assignment condition: a member of a consumer group that holds no partition is a normal
 *   state - a rolling update runs the new pod beside the old one, and a handler may have more
 *   replicas than its topic has partitions - and /health drives the readiness and liveness
 *   probes, so counting it as DOWN restarts a healthy pod in a loop.
 *
 * @param {object} consumer The consumer for a topic
 * @param {string} topic The topic the consumer is subscribed to
 *
 * @returns Promise<boolean> Whether the consumer is healthy
 */
const isConsumerHealthy = async (consumer, topic) => {
  const isConnected = consumer.isConnected()
  const isPollHealthy = consumer.isPollHealthy()
  // Same timeout isHealthy() used, so a slow broker still reports DOWN instead of hanging the probe.
  const metaData = await consumer.getMetadataSync({ topic, timeout: METADATA_TIMEOUT_MS })
  // A missing topic comes back as a metadata entry with the topic's name and no partitions:
  // node-rdkafka drops the topic error code, so the name alone does not prove the topic exists.
  const isTopicHealthy = metaData.topics.some(t => t.name === topic && t.partitions.length > 0)
  const isHealthy = isConnected && isPollHealthy && isTopicHealthy

  if (!isHealthy) {
    Logger.isWarnEnabled && Logger.warn(`consumer is NOT healthy  [topic: ${topic}]`, { isConnected, isPollHealthy, isTopicHealthy })
  }

  return isHealthy
}

/**
 * @function getSubServiceHealthBroker
 *
 * @description
 *   Gets the health for the broker, by checking that each consumer is healthy.
 *   See isConsumerHealthy() for the checks, which are the ones consumer.isHealthy() from
 *   central-services-stream performs, without the partition assignment condition.
 *
 * @returns Promise<SubServiceHealth> The SubService health object for the broker
 */
const getSubServiceHealthBroker = async () => {
  let status = statusEnum.OK

  try {
    const consumerTopics = Consumer.getListOfTopics()
    const results = await Promise.all(
      consumerTopics.map(async (topic) => {
        try {
          const consumer = Consumer.getConsumer(topic)
          return await isConsumerHealthy(consumer, topic)
        } catch (err) {
          Logger.isWarnEnabled && Logger.warn(`health check failed for topic ${topic}: ${err.message}`)
          return false
        }
      })
    )

    if (results.some(healthy => !healthy)) {
      status = statusEnum.DOWN
    }
  } catch (err) {
    Logger.isWarnEnabled && Logger.warn(`getSubServiceHealthBroker failed with error ${err.message}.`)
    status = statusEnum.DOWN
  }

  return {
    name: serviceName.broker,
    status
  }
}

/**
 * @function getSubServiceHealthDatastore
 *
 * @description
 *   Gets the health of the Datastore by ensuring the table is currently locked
 *   in a migration state. This implicity checks the connection with the database.
 *
 * @returns Promise<SubServiceHealth> The SubService health object for the broker
 */
const getSubServiceHealthDatastore = async () => {
  let status = statusEnum.OK

  try {
    const isLocked = await MigrationLockModel.getIsMigrationLocked()
    if (isLocked) {
      status = statusEnum.DOWN
    }
  } catch (err) {
    Logger.warn(`getSubServiceHealthDatastore failed with error ${err.message}.`, err)
    status = statusEnum.DOWN
  }

  return {
    name: serviceName.datastore,
    status
  }
}

const getSubServiceHealthProxyCache = async () => {
  const proxyCache = ProxyCache.getCache()
  const healthCheck = await proxyCache.healthCheck()
  return {
    name: 'proxyCache',
    status: healthCheck ? statusEnum.OK : statusEnum.DOWN
  }
}

module.exports = {
  getSubServiceHealthBroker,
  getSubServiceHealthDatastore,
  getSubServiceHealthProxyCache
}
