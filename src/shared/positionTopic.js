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

const { Util: { Kafka }, Enum } = require('@mojaloop/central-services-shared')
const Config = require('../lib/config')

// Every position message goes to the batch position handler. Its topic is named from the general topic
// template, like other topics: topic-transfer-position-batch.
const POSITION_BATCH_ACTION = 'position-batch'

/**
 * @function getPositionTopic
 * @description The topic of the batch position handler, which processes every position message.
 * @param {object} config - the application config (defaults to the loaded config)
 * @returns {string} - the topic name, e.g. topic-transfer-position-batch
 */
const getPositionTopic = (config = Config) => Kafka.transformGeneralTopicName(
  config.KAFKA_CONFIG.TOPIC_TEMPLATES.GENERAL_TOPIC_TEMPLATE.TEMPLATE,
  Enum.Events.Event.Type.TRANSFER,
  POSITION_BATCH_ACTION
)

module.exports = {
  getPositionTopic
}
