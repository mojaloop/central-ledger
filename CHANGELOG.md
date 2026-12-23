# Changelog

All notable changes to this project will be documented in this file. See [standard-version](https://github.com/conventional-changelog/standard-version) for commit guidelines.

### [21.0.8](https://github.com/mojaloop/central-ledger/compare/v21.0.7...v21.0.8) (2026-12-23)


### Bug Fixes

* **timeouts:** don't expire a FX conversion whose transfer was fulfilled in time ([#1338](https://github.com/mojaloop/central-ledger/issues/1338)) ([2f18fff](https://github.com/mojaloop/central-ledger/commit/2f18fff568d4ed70046b733a0ee637e7c20d551b))
* **timeouts:** register each fxTransfer for expiry once ([#1340](https://github.com/mojaloop/central-ledger/issues/1340)) ([5a157e5](https://github.com/mojaloop/central-ledger/commit/5a157e5f8107527423019745f2fa1e215255b1e1))


### Chore

* **sbom:** update sbom [skip ci] ([8431767](https://github.com/mojaloop/central-ledger/commit/8431767213dff802e4823c3668b519e814935de7))

### [21.0.7](https://github.com/mojaloop/central-ledger/compare/v21.0.6...v21.0.7) (2026-12-18)


### Chore

* **sbom:** update sbom [skip ci] ([10f457a](https://github.com/mojaloop/central-ledger/commit/10f457ae1ebd30327c773f1697df154c9cf3bea6))


### CI

* mark the package private so the NPM release stops [mojaloop/[#4599](https://github.com/mojaloop/central-ledger/issues/4599)] ([#1337](https://github.com/mojaloop/central-ledger/issues/1337)) ([71f1861](https://github.com/mojaloop/central-ledger/commit/71f1861b9f4812cb49bd20ed61c0596703e105f3)), closes [#1334](https://github.com/mojaloop/central-ledger/issues/1334)

### [21.0.6](https://github.com/mojaloop/central-ledger/compare/v21.0.5...v21.0.6) (2026-12-17)


### Bug Fixes

* **settlement:** register the enums server method in the settlement routes plugin ([#1336](https://github.com/mojaloop/central-ledger/issues/1336)) ([0b57d07](https://github.com/mojaloop/central-ledger/commit/0b57d074d7a567be9fac8141654062d6ffa2dace)), closes [mojaloop/project#4634](https://github.com/mojaloop/project/issues/4634)


### Chore

* **sbom:** update sbom [skip ci] ([b8afdf9](https://github.com/mojaloop/central-ledger/commit/b8afdf9df18a392280f014247b26377fccd819c9))

### [21.0.5](https://github.com/mojaloop/central-ledger/compare/v21.0.4...v21.0.5) (2026-12-16)


### Bug Fixes

* **bulk:** send the bulk result to the payer and payee again ([#1335](https://github.com/mojaloop/central-ledger/issues/1335)) ([475c06a](https://github.com/mojaloop/central-ledger/commit/475c06a2660f87a012b24931a4004563b9a8f4a2)), closes [mojaloop/project#4664](https://github.com/mojaloop/project/issues/4664)


### Chore

* **sbom:** update sbom [skip ci] ([a76fb51](https://github.com/mojaloop/central-ledger/commit/a76fb51a6c5600aa63ac285b35b587f5b99e9f1e))

### [21.0.4](https://github.com/mojaloop/central-ledger/compare/v21.0.3...v21.0.4) (2026-12-16)


### Chore

* **sbom:** update sbom [skip ci] ([59713d6](https://github.com/mojaloop/central-ledger/commit/59713d66e9f3d88cd47fa815ebfbe69e1b13b2e0))


### CI

* stop the NPM release of central-ledger [mojaloop/[#4599](https://github.com/mojaloop/central-ledger/issues/4599)] ([#1334](https://github.com/mojaloop/central-ledger/issues/1334)) ([2bc91e9](https://github.com/mojaloop/central-ledger/commit/2bc91e97df46eed9d1bd549d7c71c6574d314e07))

### [21.0.3](https://github.com/mojaloop/central-ledger/compare/v21.0.2...v21.0.3) (2026-12-16)


### Bug Fixes

* **position:** keep the error description in validation abort notifications ([#1328](https://github.com/mojaloop/central-ledger/issues/1328)) ([f2379c7](https://github.com/mojaloop/central-ledger/commit/f2379c743c2aec9cd89e192617015312973956dd)), closes [mojaloop/project#4603](https://github.com/mojaloop/project/issues/4603)


### Chore

* **sbom:** update sbom [skip ci] ([25d0502](https://github.com/mojaloop/central-ledger/commit/25d050230624c9253212416a6f9694ac5ca91017))

### [21.0.2](https://github.com/mojaloop/central-ledger/compare/v21.0.1...v21.0.2) (2026-12-16)


### Bug Fixes

* **config:** pass DATABASE.ADDITIONAL_CONNECTION_OPTIONS to the database connection ([#1333](https://github.com/mojaloop/central-ledger/issues/1333)) ([0f924a0](https://github.com/mojaloop/central-ledger/commit/0f924a0c544a7c98c37d2113e3570acbb075b792))


### Chore

* **sbom:** update sbom [skip ci] ([aad5f15](https://github.com/mojaloop/central-ledger/commit/aad5f15f764ab45d874c5c41f007d2a0b59e86b0))

### [21.0.1](https://github.com/mojaloop/central-ledger/compare/v21.0.0...v21.0.1) (2026-12-15)


### Bug Fixes

* **timeout:** restore DIST_LOCK.enabled and FORWARDED_MAX_ATTEMPTS config ([#1332](https://github.com/mojaloop/central-ledger/issues/1332)) ([52ad5c3](https://github.com/mojaloop/central-ledger/commit/52ad5c3792462afbb81614f4f53edf01ef30da58))


### Chore

* **sbom:** update sbom [skip ci] ([82e00ec](https://github.com/mojaloop/central-ledger/commit/82e00ec18480c1a43341eea988b75bb683407ae1))

## [21.0.0](https://github.com/mojaloop/central-ledger/compare/v20.6.3...v21.0.0) (2026-12-14)


### ⚠ BREAKING CHANGES

* process bulk transfers in the batch position handler (#1331)

### Features

* process bulk transfers in the batch position handler ([#1331](https://github.com/mojaloop/central-ledger/issues/1331)) ([1d0dd9f](https://github.com/mojaloop/central-ledger/commit/1d0dd9fe798c4f42d0b63acc39f62ba720bdb518))


### Chore

* **sbom:** update sbom [skip ci] ([d8b04c8](https://github.com/mojaloop/central-ledger/commit/d8b04c81ef9307e73b9cab2c05a1e8adcabdf609))

### [20.6.3](https://github.com/mojaloop/central-ledger/compare/v20.6.2...v20.6.3) (2026-12-11)


### Chore

* **sbom:** update sbom [skip ci] ([0a2ad4f](https://github.com/mojaloop/central-ledger/commit/0a2ad4f5107a50babf70ba17f3730217d3731169))


### Documentation

* document releasing settlement in the central-ledger image [mojaloop/[#4599](https://github.com/mojaloop/central-ledger/issues/4599)] ([#1325](https://github.com/mojaloop/central-ledger/issues/1325)) ([d61ad16](https://github.com/mojaloop/central-ledger/commit/d61ad161e6306a7ffcf6b867bf7e5182601d5ef2))

### [20.6.2](https://github.com/mojaloop/central-ledger/compare/v20.6.1...v20.6.2) (2026-12-08)


### Bug Fixes

* check the sender of a prepare when the payer or payee is in another scheme ([#1329](https://github.com/mojaloop/central-ledger/issues/1329)) ([4016cbc](https://github.com/mojaloop/central-ledger/commit/4016cbc686c1c24cd30aa9d9c0f44d3c6287f53b))


### Chore

* **sbom:** update sbom [skip ci] ([79e99f3](https://github.com/mojaloop/central-ledger/commit/79e99f39c65e1182c04718b37f336930377d54ba))

### [20.6.1](https://github.com/mojaloop/central-ledger/compare/v20.6.0...v20.6.1) (2026-12-08)


### Bug Fixes

* **fx:** validate the payer of a determining transfer ([#1327](https://github.com/mojaloop/central-ledger/issues/1327)) ([430a2b4](https://github.com/mojaloop/central-ledger/commit/430a2b474ab4ced534ffbd445d497dc89cb27f24))


### Chore

* **sbom:** update sbom [skip ci] ([0cc8881](https://github.com/mojaloop/central-ledger/commit/0cc8881a4e127094f09b0ca65ce9353dc38bcfda))

## [20.6.0](https://github.com/mojaloop/central-ledger/compare/v20.5.4...v20.6.0) (2026-12-07)


### Features

* **testing:** add a tigerbeetle runner for the harness ([#1326](https://github.com/mojaloop/central-ledger/issues/1326)) ([bc31105](https://github.com/mojaloop/central-ledger/commit/bc31105c2ec363f4ebccf1fbe14e187cbe136a5c))
* **testing:** add content-aware drainMessages() to harness ([#1318](https://github.com/mojaloop/central-ledger/issues/1318)) ([bd292ab](https://github.com/mojaloop/central-ledger/commit/bd292abd0f40b5c3a44b94e08cb7f1ea9a3361df))


### Chore

* **sbom:** update sbom [skip ci] ([4eede67](https://github.com/mojaloop/central-ledger/commit/4eede67c0e4d696d1a3ca7932c1ce63f71c0f85b))


### Refactors

* **testing:** move `harness.ts` into testing/harness ([#1330](https://github.com/mojaloop/central-ledger/issues/1330)) ([70b06d6](https://github.com/mojaloop/central-ledger/commit/70b06d609611e1745ed00e5d46eca29081ce58e4))

### [20.5.4](https://github.com/mojaloop/central-ledger/compare/v20.5.3...v20.5.4) (2026-11-27)


### Bug Fixes

* check the proxy on fulfil callbacks for a payee or FXP in another scheme ([#1323](https://github.com/mojaloop/central-ledger/issues/1323)) ([99aaef9](https://github.com/mojaloop/central-ledger/commit/99aaef97bcdfa6662994c24cdc816bdfb7108f0d))


### Chore

* **sbom:** update sbom [skip ci] ([0f59aea](https://github.com/mojaloop/central-ledger/commit/0f59aeaf8871b1801841ba6037e304ed84091c9f))

### [20.5.3](https://github.com/mojaloop/central-ledger/compare/v20.5.2...v20.5.3) (2026-11-26)


### Bug Fixes

* reject a bulk fulfil callback from the wrong party to its sender only ([#1322](https://github.com/mojaloop/central-ledger/issues/1322)) ([9dc90ab](https://github.com/mojaloop/central-ledger/commit/9dc90ab996d6b8e649f6cc629d6de7af3c33d0d8))


### Chore

* **sbom:** update sbom [skip ci] ([7996653](https://github.com/mojaloop/central-ledger/commit/7996653191eb90aef4669c329e22a546c43c8caf))

### [20.5.2](https://github.com/mojaloop/central-ledger/compare/v20.5.1...v20.5.2) (2026-11-24)


### Bug Fixes

* only the payee can decide a transfer, and only while it is reserved ([#1321](https://github.com/mojaloop/central-ledger/issues/1321)) ([bc84fec](https://github.com/mojaloop/central-ledger/commit/bc84fec976f8086dbfb3ea4e45ce1f0275074ce7))


### Chore

* **sbom:** update sbom [skip ci] ([54e7dfe](https://github.com/mojaloop/central-ledger/commit/54e7dfe504f2d4147ddc2009889840fd9e50bec9))

### [20.5.1](https://github.com/mojaloop/central-ledger/compare/v20.5.0...v20.5.1) (2026-11-20)


### Bug Fixes

* **timeouts:** notify transfers that expire before reservation, and make timeout-reserved idempotent ([#1320](https://github.com/mojaloop/central-ledger/issues/1320)) ([7e11fda](https://github.com/mojaloop/central-ledger/commit/7e11fdaa11e58dc2902021c0e1df1a1e25b5e16e))


### Chore

* **sbom:** update sbom [skip ci] ([5dbc6dd](https://github.com/mojaloop/central-ledger/commit/5dbc6dd1185b4a1263f585b8e51f97783b566ad2))

## [20.5.0](https://github.com/mojaloop/central-ledger/compare/v20.4.1...v20.5.0) (2026-11-19)


### Features

* **settlement:** port central-settlement changes since the [#1286](https://github.com/mojaloop/central-ledger/issues/1286) copy [mojaloop/[#4547](https://github.com/mojaloop/central-ledger/issues/4547)] ([#1317](https://github.com/mojaloop/central-ledger/issues/1317)) ([321d551](https://github.com/mojaloop/central-ledger/commit/321d5513a80d85e8d6358856cb4d7ff53ba519f6)), closes [mojaloop/central-settlement#478](https://github.com/mojaloop/central-settlement/issues/478) [mojaloop/central-settlement#490](https://github.com/mojaloop/central-settlement/issues/490) [mojaloop/central-settlement#497](https://github.com/mojaloop/central-settlement/issues/497) [central-settlement#478](https://github.com/mojaloop/central-settlement/issues/478) [#686](https://github.com/mojaloop/central-ledger/issues/686) [mojaloop/central-ledger#1318](https://github.com/mojaloop/central-ledger/issues/1318) [#1318](https://github.com/mojaloop/central-ledger/issues/1318) [#1318](https://github.com/mojaloop/central-ledger/issues/1318) [mojaloop/central-ledger#1318](https://github.com/mojaloop/central-ledger/issues/1318) [mojaloop/central-services-logger#89](https://github.com/mojaloop/central-services-logger/issues/89)


### Chore

* **sbom:** update sbom [skip ci] ([cb61475](https://github.com/mojaloop/central-ledger/commit/cb61475d68dc4e9ce28b92c2a28f5c85a6c241a9))

### [20.4.1](https://github.com/mojaloop/central-ledger/compare/v20.4.0...v20.4.1) (2026-11-19)


### Bug Fixes

* make batch position handler idempotent ([#1313](https://github.com/mojaloop/central-ledger/issues/1313)) ([369cb50](https://github.com/mojaloop/central-ledger/commit/369cb5018b9e08c574e5bf1840fd7b0c609ec9a6))


### Chore

* **sbom:** update sbom [skip ci] ([69cdf67](https://github.com/mojaloop/central-ledger/commit/69cdf670d69c9eefbef00022e9e9e859aa6ef01b))

## [20.4.0](https://github.com/mojaloop/central-ledger/compare/v20.3.3...v20.4.0) (2026-11-12)


### Features

* `ledger` interface, message bus abstraction ([#1314](https://github.com/mojaloop/central-ledger/issues/1314)) ([5186ed7](https://github.com/mojaloop/central-ledger/commit/5186ed71f27059b95f509d61ac955d8248ad45fd))


### Chore

* **sbom:** update sbom [skip ci] ([bd93a5e](https://github.com/mojaloop/central-ledger/commit/bd93a5e51b7f81e35f1ee76c540a4540554983e4))

### [20.3.3](https://github.com/mojaloop/central-ledger/compare/v20.3.2...v20.3.3) (2026-11-12)


### Bug Fixes

* allow aborting expired recordFundsOut reservations ([#1310](https://github.com/mojaloop/central-ledger/issues/1310)) ([bd2b8c0](https://github.com/mojaloop/central-ledger/commit/bd2b8c022a38e1d97b018f5138b757876751f54c))
* **deps:** override mongoose to 9.11.4 to clear security advisories ([#1316](https://github.com/mojaloop/central-ledger/issues/1316)) ([6bb40cc](https://github.com/mojaloop/central-ledger/commit/6bb40cc2f776baa694de2e701b843a6d73c42f5d))


### Chore

* **sbom:** update sbom [skip ci] ([a27ce85](https://github.com/mojaloop/central-ledger/commit/a27ce857baf6ba9493dae3cd0d78f79a9aa56aa1))

### [20.3.2](https://github.com/mojaloop/central-ledger/compare/v20.3.1...v20.3.2) (2026-11-05)


### Bug Fixes

* prepare batch liquidity loosening ([#1312](https://github.com/mojaloop/central-ledger/issues/1312)) ([bb9b115](https://github.com/mojaloop/central-ledger/commit/bb9b1150884059fc0adbe615b20fde636058eed6))


### Chore

* **sbom:** update sbom [skip ci] ([4286e64](https://github.com/mojaloop/central-ledger/commit/4286e64e9afada6ef9fc06dd099c3002a4dca8c2))

### [20.3.1](https://github.com/mojaloop/central-ledger/compare/v20.3.0...v20.3.1) (2026-10-22)


### Bug Fixes

* **settlement:** param coercion to integer due to API behavior change plus repo maintenance ([#1306](https://github.com/mojaloop/central-ledger/issues/1306)) ([6352d50](https://github.com/mojaloop/central-ledger/commit/6352d509d37cd0248b7e0288906ef07319b04a55)), closes [mojaloop/central-services-shared#539](https://github.com/mojaloop/central-services-shared/issues/539) [#1286](https://github.com/mojaloop/central-ledger/issues/1286) [#1307](https://github.com/mojaloop/central-ledger/issues/1307)


### Chore

* **sbom:** update sbom [skip ci] ([d095ab2](https://github.com/mojaloop/central-ledger/commit/d095ab2e9b9f78cf451de32306455a3ed2111d43))
* update dependencies and remove legacy tap-spec formatter ([#1300](https://github.com/mojaloop/central-ledger/issues/1300)) ([593fad2](https://github.com/mojaloop/central-ledger/commit/593fad22c7d232b0bab4f5aac9b99e9de3bc20e1))

## [20.3.0](https://github.com/mojaloop/central-ledger/compare/v20.2.0...v20.3.0) (2026-10-01)


### Features

* upgrade streaming lib version to add more metrics ([#1307](https://github.com/mojaloop/central-ledger/issues/1307)) ([c13f8ce](https://github.com/mojaloop/central-ledger/commit/c13f8cebfd91f4312a32182df5c915d3ebfee277))


### Chore

* **sbom:** update sbom [skip ci] ([9aa0385](https://github.com/mojaloop/central-ledger/commit/9aa0385feadde5febf8e816b2fe7b23076d2c7e5))

## [20.2.0](https://github.com/mojaloop/central-ledger/compare/v20.1.1...v20.2.0) (2026-09-17)


### Features

* adding security.txt file, accompanying changes to address pre-commit hook failures ([#1304](https://github.com/mojaloop/central-ledger/issues/1304)) ([2f2831c](https://github.com/mojaloop/central-ledger/commit/2f2831c8c6912b3fa2003de745b5062bc6ee881b))


### Chore

* **sbom:** update sbom [skip ci] ([1625f4a](https://github.com/mojaloop/central-ledger/commit/1625f4a2d4ef8fb96a09c2f6ed77657e3230814b))

### [20.1.1](https://github.com/mojaloop/central-ledger/compare/v20.1.0...v20.1.1) (2026-09-17)


### Bug Fixes

* knexfile hardcoded mysql driver breaks migrations on MySQL 9 ([#1302](https://github.com/mojaloop/central-ledger/issues/1302)) ([9b41289](https://github.com/mojaloop/central-ledger/commit/9b41289ba609ae1b7368ef27ffc862f63e72efc5))


### Chore

* **sbom:** update sbom [skip ci] ([71dd934](https://github.com/mojaloop/central-ledger/commit/71dd934322b5c18c89eea3a3669b731886abc8c0))

## [20.1.0](https://github.com/mojaloop/central-ledger/compare/v20.0.0...v20.1.0) (2026-09-16)


### Features

* commit kafka messages asynchronously instead of blocking commit ([#1301](https://github.com/mojaloop/central-ledger/issues/1301)) ([128174a](https://github.com/mojaloop/central-ledger/commit/128174a757bb7aa4ca8b76f51ef560a4a1e0f9cb))


### Chore

* **sbom:** update sbom [skip ci] ([9dbc9a0](https://github.com/mojaloop/central-ledger/commit/9dbc9a084a5af742247a43efcf1a7a1c893de239))

## [20.0.0](https://github.com/mojaloop/central-ledger/compare/v19.14.0...v20.0.0) (2026-09-08)


### ⚠ BREAKING CHANGES

* malformed-request validation errors now return FSPIOP 3100 (Ajv) where joi returned 3101 "Malformed syntax" (GP test 'Check Settlements Error #956')

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>

### Features

* add strict typing to config values, along with comprehensive validation ([#1247](https://github.com/mojaloop/central-ledger/issues/1247)) ([771b9c8](https://github.com/mojaloop/central-ledger/commit/771b9c85768742f804d3b82e50b2f67bb66363da))
* add typescript and basic `tsc` build ([#1243](https://github.com/mojaloop/central-ledger/issues/1243)) ([f84f8a6](https://github.com/mojaloop/central-ledger/commit/f84f8a6447de6e17769330680d5acbefed5f7975))
* migrate admin and settlement APIs to OpenAPI 3.1 and openapi-… ([#1291](https://github.com/mojaloop/central-ledger/issues/1291)) ([3c26529](https://github.com/mojaloop/central-ledger/commit/3c265297bd6ae54ff209556f57e962915ca9c8cf)), closes [mojaloop/#4479](https://github.com/mojaloop/project/issues/4479)


### Bug Fixes

* config and unit tests for merged settlement codebase ([5738fdd](https://github.com/mojaloop/central-ledger/commit/5738fdd2dc78ad7b4efbd7d6d7bdcc7313f06d1e))
* return thresholdAlarmPercentage from participant limit facade fo… ([#1288](https://github.com/mojaloop/central-ledger/issues/1288)) ([35b8dfa](https://github.com/mojaloop/central-ledger/commit/35b8dfa4c40ae3b36de43ec45767029768d6c777)), closes [mojaloop/#4479](https://github.com/mojaloop/project/issues/4479)


### Refactors

* copy in central-settlement codebase ([#1286](https://github.com/mojaloop/central-ledger/issues/1286)) ([3f65163](https://github.com/mojaloop/central-ledger/commit/3f65163c6dc48d6c63eab3edbc46d577f6834d36))


### Tests

* rewrite integration tests in Typescript, using new test harness ([#1287](https://github.com/mojaloop/central-ledger/issues/1287)) ([1fe6767](https://github.com/mojaloop/central-ledger/commit/1fe67675a67fee630e3763649238ceaaecb22355))


### Chore

* npm audit fixes ([27c4ee1](https://github.com/mojaloop/central-ledger/commit/27c4ee181d9d0bcc8ba2cb9069f835cc4d54443c))
* override vulns ([457f0b7](https://github.com/mojaloop/central-ledger/commit/457f0b7fc4e36477b16e7f68e824273e74d3a879))
* **sbom:** update sbom [skip ci] ([ddc7fe3](https://github.com/mojaloop/central-ledger/commit/ddc7fe3af88e5c327a46ec59f3cf46a7cda47b18))
* update config imports, add test override for global tests ([#1270](https://github.com/mojaloop/central-ledger/issues/1270)) ([bd47d26](https://github.com/mojaloop/central-ledger/commit/bd47d262af2da2f98a1da3b461362c5a03decfa3))

## [19.14.0](https://github.com/mojaloop/central-ledger/compare/v19.13.2...v19.14.0) (2026-03-19)


### Features

* vendor the condition check from five-bells-condition into cryptoConditions ([#1264](https://github.com/mojaloop/central-ledger/issues/1264)) ([4d7c4d2](https://github.com/mojaloop/central-ledger/commit/4d7c4d27f5d24fc818c7663a966ca8bf8f855b65))


### Bug Fixes

* undefined fulfilment error not thrown ([#1281](https://github.com/mojaloop/central-ledger/issues/1281)) ([a9361d4](https://github.com/mojaloop/central-ledger/commit/a9361d4ee5d3fb44ca0cc0ceca893c0d2ff35b84))


### Chore

* **sbom:** update sbom [skip ci] ([21ce9d4](https://github.com/mojaloop/central-ledger/commit/21ce9d455e89568af3e6618b1528425afbbb7b2c))

### [19.13.2](https://github.com/mojaloop/central-ledger/compare/v19.13.1...v19.13.2) (2026-02-27)


### Chore

* maintenance updates ([#1260](https://github.com/mojaloop/central-ledger/issues/1260)) ([464c50c](https://github.com/mojaloop/central-ledger/commit/464c50cda674ee63b23e94e2b9ff19ce4cd807f0))
* **sbom:** update sbom [skip ci] ([2df7c77](https://github.com/mojaloop/central-ledger/commit/2df7c7731a9722d1ace56919ebbdef076ef1295c))

### [19.13.1](https://github.com/mojaloop/central-ledger/compare/v19.13.0...v19.13.1) (2026-02-26)


### Bug Fixes

* make fxQuoteConversionTerms.sourceAmount nullable ([#1267](https://github.com/mojaloop/central-ledger/issues/1267)) ([f770970](https://github.com/mojaloop/central-ledger/commit/f770970159fdf5624c0763562edff89db97beb5c))


### Chore

* **sbom:** update sbom [skip ci] ([b834732](https://github.com/mojaloop/central-ledger/commit/b834732ce99fd8639a5e35f410294f1fef391c82))

## [19.13.0](https://github.com/mojaloop/central-ledger/compare/v19.12.8...v19.13.0) (2026-02-26)


### Features

* change from glob npm module to native glob ([#1265](https://github.com/mojaloop/central-ledger/issues/1265)) ([677b0e6](https://github.com/mojaloop/central-ledger/commit/677b0e6c9dd2c56fd87ab1f4883d8ee35893ab41))


### Bug Fixes

* knex migration not null column backfill data ([#1268](https://github.com/mojaloop/central-ledger/issues/1268)) ([a50e989](https://github.com/mojaloop/central-ledger/commit/a50e9891f7f6e08ed0d4cd82c4ea7ed58025eab5))


### Chore

* **sbom:** update sbom [skip ci] ([bff254f](https://github.com/mojaloop/central-ledger/commit/bff254f5054b854b5a51b1083a025d5dcaddbc3a))

### [19.12.8](https://github.com/mojaloop/central-ledger/compare/v19.12.7...v19.12.8) (2026-02-20)


### Bug Fixes

* grype scan override ([#1259](https://github.com/mojaloop/central-ledger/issues/1259)) ([6a64210](https://github.com/mojaloop/central-ledger/commit/6a642106bdd18dfd8eb15501845dff1f162ab960))


### Chore

* **sbom:** update sbom [skip ci] ([fb0e383](https://github.com/mojaloop/central-ledger/commit/fb0e38387b2111f7faab5e5ddac30f5a3fc9ed69))

### [19.12.7](https://github.com/mojaloop/central-ledger/compare/v19.12.6...v19.12.7) (2026-02-19)


### Bug Fixes

* remove deprecated mongodb option ([#1258](https://github.com/mojaloop/central-ledger/issues/1258)) ([7a490fe](https://github.com/mojaloop/central-ledger/commit/7a490fef4dc3d33edad944fba762fc00a9efddfe))


### Chore

* **sbom:** update sbom [skip ci] ([14a29f3](https://github.com/mojaloop/central-ledger/commit/14a29f3341dfc9d32c550838032d2758dceeea2d))

### [19.12.6](https://github.com/mojaloop/central-ledger/compare/v19.12.5...v19.12.6) (2026-02-17)


### Bug Fixes

* do not modify the abort message in position handler [#4317](https://github.com/mojaloop/central-ledger/issues/4317) ([#1253](https://github.com/mojaloop/central-ledger/issues/1253)) ([b24e4d1](https://github.com/mojaloop/central-ledger/commit/b24e4d10c5676c7a367f76c4c4fb40d42805e61e))


### Chore

* **sbom:** update sbom [skip ci] ([bb4e00a](https://github.com/mojaloop/central-ledger/commit/bb4e00af92eea46bb9ceafc3f97ce43e5504fbd0))

### [19.12.5](https://github.com/mojaloop/central-ledger/compare/v19.12.4...v19.12.5) (2026-02-05)


### Chore

* dep update ([#1244](https://github.com/mojaloop/central-ledger/issues/1244)) ([5259690](https://github.com/mojaloop/central-ledger/commit/52596900ee55a72c795ac8f98ea9dbf0b2c7ac05))
* **sbom:** update sbom [skip ci] ([6621beb](https://github.com/mojaloop/central-ledger/commit/6621beb2f0ff042929c236efd000ace576f5f257))

### [19.12.4](https://github.com/mojaloop/central-ledger/compare/v19.12.3...v19.12.4) (2026-02-04)


### Chore

* enhance Kafka health check ([#1238](https://github.com/mojaloop/central-ledger/issues/1238)) ([66ac508](https://github.com/mojaloop/central-ledger/commit/66ac50805618b2043707dcf4eb829b1fae1624ac))
* **sbom:** update sbom [skip ci] ([24d76ec](https://github.com/mojaloop/central-ledger/commit/24d76ec0cefd2b2ba5bcc4b0e04e1801785f8add))

### [19.12.3](https://github.com/mojaloop/central-ledger/compare/v19.12.2...v19.12.3) (2026-02-04)


### Bug Fixes

* add new vulnerability exclusion GHSA-3966-f6p6-2qr9 ([#1242](https://github.com/mojaloop/central-ledger/issues/1242)) ([9211389](https://github.com/mojaloop/central-ledger/commit/9211389e8a3eb61a46fd31f52d27cf19a512ff49))
* expiration check on reserved forwarded transfers ([#1235](https://github.com/mojaloop/central-ledger/issues/1235)) ([8d2a569](https://github.com/mojaloop/central-ledger/commit/8d2a569915ad3ad38078659a2e61365b5629f0fa))


### Chore

* **sbom:** update sbom [skip ci] ([c8c800a](https://github.com/mojaloop/central-ledger/commit/c8c800ada03f4e8af29043fece06abb398369b1f))

### [19.12.2](https://github.com/mojaloop/central-ledger/compare/v19.12.1...v19.12.2) (2026-02-03)


### Chore

* bump dep ([#1241](https://github.com/mojaloop/central-ledger/issues/1241)) ([1917673](https://github.com/mojaloop/central-ledger/commit/1917673902174c305828e50a02620821f4b9eff6))
* **sbom:** update sbom [skip ci] ([e9315ab](https://github.com/mojaloop/central-ledger/commit/e9315ab8263c6dbee99f7277bc98d279154d9399))

### [19.12.1](https://github.com/mojaloop/central-ledger/compare/v19.12.0...v19.12.1) (2026-01-29)


### Chore

* **sbom:** update sbom [skip ci] ([371702b](https://github.com/mojaloop/central-ledger/commit/371702b8ad6d821a4d9f1d14649d26614d274a6a))
* update audit ([#1240](https://github.com/mojaloop/central-ledger/issues/1240)) ([b962b8d](https://github.com/mojaloop/central-ledger/commit/b962b8dd92c912e504d7424b9310d8cecaca0826))
* update dependencies and audit ([#1239](https://github.com/mojaloop/central-ledger/issues/1239)) ([5885a2f](https://github.com/mojaloop/central-ledger/commit/5885a2f2583087f1fdb86b05a16ecc8c9b97e9b6))

## [19.12.0](https://github.com/mojaloop/central-ledger/compare/v19.11.8...v19.12.0) (2026-01-16)


### Features

* publish notification get msg on external participant ([#1229](https://github.com/mojaloop/central-ledger/issues/1229)) ([44ac5be](https://github.com/mojaloop/central-ledger/commit/44ac5be2ba2c0d5fd04cc0f5cd1992e9c9bb48f2))
* timeout forwarded messages ([#1227](https://github.com/mojaloop/central-ledger/issues/1227)) ([d5a6219](https://github.com/mojaloop/central-ledger/commit/d5a62196ba668efdede21017aa90744aa622530c))


### Chore

* **sbom:** update sbom [skip ci] ([955a100](https://github.com/mojaloop/central-ledger/commit/955a10018c92cdd4dc38e3772d2aa624195566d7))

### [19.11.8](https://github.com/mojaloop/central-ledger/compare/v19.11.7...v19.11.8) (2026-01-07)


### Bug Fixes

* ignore npm glob ([#1234](https://github.com/mojaloop/central-ledger/issues/1234)) ([5730014](https://github.com/mojaloop/central-ledger/commit/573001423933af845c679acc5b7b4d0b1bb841c5))
* update glob package to version 10.5.0 to avoid CVE-2025-64756 ([#1233](https://github.com/mojaloop/central-ledger/issues/1233)) ([7de285e](https://github.com/mojaloop/central-ledger/commit/7de285eb370b3a2eacecec37e00722136a6037e2))


### Chore

* **sbom:** update sbom [skip ci] ([ca70e0f](https://github.com/mojaloop/central-ledger/commit/ca70e0fc45ffe6da2d3e7d719484c20da562dac7))

### [19.11.7](https://github.com/mojaloop/central-ledger/compare/v19.11.6...v19.11.7) (2026-01-07)


### Bug Fixes

* **csi-1091:** add condition on adjust limits ([#1232](https://github.com/mojaloop/central-ledger/issues/1232)) ([f04d0cb](https://github.com/mojaloop/central-ledger/commit/f04d0cbff4d38a01eb2bed94988e243afb4f70de))


### Chore

* **sbom:** update sbom [skip ci] ([867ee56](https://github.com/mojaloop/central-ledger/commit/867ee5691c56b1b3b14f8e64e49cc0945297d972))

### [19.11.6](https://github.com/mojaloop/central-ledger/compare/v19.11.5...v19.11.6) (2026-01-04)


### Chore

* bump dep and audit ([#1231](https://github.com/mojaloop/central-ledger/issues/1231)) ([f35384e](https://github.com/mojaloop/central-ledger/commit/f35384e90a063916b984868f4dbab7df8405e49f))
* **sbom:** update sbom [skip ci] ([4906785](https://github.com/mojaloop/central-ledger/commit/4906785297634338da95d3f0bf781030c4e3a8ab))

### [19.11.5](https://github.com/mojaloop/central-ledger/compare/v19.11.4...v19.11.5) (2025-12-18)


### Chore

* **ci:** update CircleCI orb to 1.1.9 ([#1228](https://github.com/mojaloop/central-ledger/issues/1228)) ([4253e8d](https://github.com/mojaloop/central-ledger/commit/4253e8d0407a3e823b68670f274c14735b33a8c0))
* **sbom:** update sbom [skip ci] ([553ac99](https://github.com/mojaloop/central-ledger/commit/553ac99d8dbcd6c6e1947f6e4320b01c27bd9d6a))

### [19.11.4](https://github.com/mojaloop/central-ledger/compare/v19.11.3...v19.11.4) (2025-12-17)


### Bug Fixes

* use catbox policy.get for proper concurrency handling ([#1226](https://github.com/mojaloop/central-ledger/issues/1226)) ([ce5d587](https://github.com/mojaloop/central-ledger/commit/ce5d58771eed8aeab0014adf83bdc523deb9ae25))


### Chore

* **sbom:** update sbom [skip ci] ([b6764c2](https://github.com/mojaloop/central-ledger/commit/b6764c277e9aa6c908da7d1718ba256e522758d3))

### [19.11.3](https://github.com/mojaloop/central-ledger/compare/v19.11.2...v19.11.3) (2025-10-27)


### Bug Fixes

* remove fulfil depdendant from being timedout ([#1219](https://github.com/mojaloop/central-ledger/issues/1219)) ([1503cf2](https://github.com/mojaloop/central-ledger/commit/1503cf22ac57e9b2afd2552c153895b54c0b7bb3))


### Chore

* **sbom:** update sbom [skip ci] ([7d981aa](https://github.com/mojaloop/central-ledger/commit/7d981aa701c5243d3f42148ef58aeae87ac2e8f4))

### [19.11.2](https://github.com/mojaloop/central-ledger/compare/v19.11.1...v19.11.2) (2025-10-09)


### Bug Fixes

* **csi-1841:** participant limit cache could process transfer without erroring ([#1218](https://github.com/mojaloop/central-ledger/issues/1218)) ([68072d9](https://github.com/mojaloop/central-ledger/commit/68072d97ba9bb628038b09282220ccfb7b951516))


### Chore

* **sbom:** update sbom [skip ci] ([3f087eb](https://github.com/mojaloop/central-ledger/commit/3f087ebea0487a5adf4622405439b921ef23a689))

### [19.11.1](https://github.com/mojaloop/central-ledger/compare/v19.11.0...v19.11.1) (2025-10-06)


### Chore

* bump deps ([#1217](https://github.com/mojaloop/central-ledger/issues/1217)) ([d6d7da5](https://github.com/mojaloop/central-ledger/commit/d6d7da5a7fa17ead256016fc326e0959c53c77ee))
* **sbom:** update sbom [skip ci] ([4c9cc07](https://github.com/mojaloop/central-ledger/commit/4c9cc073556d029f131ac7848f25d2a471067e30))

## [19.11.0](https://github.com/mojaloop/central-ledger/compare/v19.10.1...v19.11.0) (2025-10-03)


### Bug Fixes

* abort notification to fxp ([#1216](https://github.com/mojaloop/central-ledger/issues/1216)) ([75593b6](https://github.com/mojaloop/central-ledger/commit/75593b626676c5ae6dd8be2c1909e23bf1be159e))


### Chore

* **sbom:** update sbom [skip ci] ([a75f67b](https://github.com/mojaloop/central-ledger/commit/a75f67ba2ce46002b961d5b1d812b5c80a8cfd30))

### [19.10.1](https://github.com/mojaloop/central-ledger/compare/v19.10.0...v19.10.1) (2025-10-01)


### Bug Fixes

* fix transfer participant amount record for proxy debtors ([#1215](https://github.com/mojaloop/central-ledger/issues/1215)) ([ffab7cb](https://github.com/mojaloop/central-ledger/commit/ffab7cbbd19649a7987c231ee27a937e64a24a24))


### Chore

* **sbom:** update sbom [skip ci] ([522789d](https://github.com/mojaloop/central-ledger/commit/522789d40f6856842c065a0f6d117341693e7ca2))

## [19.10.0](https://github.com/mojaloop/central-ledger/compare/v19.9.2...v19.10.0) (2025-09-25)


### Bug Fixes

* fx abort notification ([#1214](https://github.com/mojaloop/central-ledger/issues/1214)) ([a34cb5e](https://github.com/mojaloop/central-ledger/commit/a34cb5eb3401c8e3b384acbb1208cb26b8a12332))


### Chore

* **sbom:** update sbom [skip ci] ([86daa44](https://github.com/mojaloop/central-ledger/commit/86daa4439990a9b0d6cddd5635cb532bdc744662))

### [19.9.2](https://github.com/mojaloop/central-ledger/compare/v19.9.1...v19.9.2) (2025-09-10)


### Bug Fixes

* **csi-1748:** use local lock with distlock ([#1212](https://github.com/mojaloop/central-ledger/issues/1212)) ([90b0d30](https://github.com/mojaloop/central-ledger/commit/90b0d309b6e862e111876a9f312300c924ac2b3e))


### Chore

* **sbom:** update sbom [skip ci] ([4d5487d](https://github.com/mojaloop/central-ledger/commit/4d5487d194cd94b6017c00d3139a6282242be222))

### [19.9.1](https://github.com/mojaloop/central-ledger/compare/v19.9.0...v19.9.1) (2025-09-10)


### Bug Fixes

* **csi-1772:** added participantNotFound FSPIOP error ([#1210](https://github.com/mojaloop/central-ledger/issues/1210)) ([0ee9ff2](https://github.com/mojaloop/central-ledger/commit/0ee9ff2218b5b561a409d0c043d058c809136c8a))


### Chore

* **sbom:** update sbom [skip ci] ([49a4d04](https://github.com/mojaloop/central-ledger/commit/49a4d04fea212a5b4a57753f86dad476ad51cb04))

## [19.9.0](https://github.com/mojaloop/central-ledger/compare/v19.8.9...v19.9.0) (2025-09-09)


### Features

* **csi-1753:** enhance distributed lock management with automatic extension and fix metrics ([#1207](https://github.com/mojaloop/central-ledger/issues/1207)) ([e3fe7c4](https://github.com/mojaloop/central-ledger/commit/e3fe7c436d4b9f2fee4feaebdb17807463742dd1))


### Chore

* bump metrics for app critical metrics ([#1209](https://github.com/mojaloop/central-ledger/issues/1209)) ([9a0c81e](https://github.com/mojaloop/central-ledger/commit/9a0c81e1e04ecad8e2007144aeebb770045c8449))
* **sbom:** update sbom [skip ci] ([8745229](https://github.com/mojaloop/central-ledger/commit/8745229476c4fabeb858910f5101d23bdb673004))

### [19.8.9](https://github.com/mojaloop/central-ledger/compare/v19.8.8...v19.8.9) (2025-09-04)


### Reverts

* Revert "fix: rename column 'change' and fix datatype on participantPositionChange table" (#1205) ([694ef0f](https://github.com/mojaloop/central-ledger/commit/694ef0ffaf78fd057738c677e8b3b925f8aaf4ce)), closes [#1205](https://github.com/mojaloop/central-ledger/issues/1205)


### Chore

* **sbom:** update sbom [skip ci] ([631d2af](https://github.com/mojaloop/central-ledger/commit/631d2afd7e007d8b9bde3c7cba2a148ee31ac3f2))

### [19.8.8](https://github.com/mojaloop/central-ledger/compare/v19.8.7...v19.8.8) (2025-09-03)


### Chore

* bump stream ([#1204](https://github.com/mojaloop/central-ledger/issues/1204)) ([fdfb7be](https://github.com/mojaloop/central-ledger/commit/fdfb7be5b7acb03eb3287738e03be0c28d472586))
* **sbom:** update sbom [skip ci] ([85992f6](https://github.com/mojaloop/central-ledger/commit/85992f682223b9b1519737a5518063c2771f9bb2))

### [19.8.7](https://github.com/mojaloop/central-ledger/compare/v19.8.6...v19.8.7) (2025-09-03)


### Bug Fixes

* rename column 'change' and fix datatype on participantPositionChange table ([#1203](https://github.com/mojaloop/central-ledger/issues/1203)) ([fd898b0](https://github.com/mojaloop/central-ledger/commit/fd898b08d1d291b0c203f7cb95972b127fd50a24))


### Chore

* **sbom:** update sbom [skip ci] ([fb35f03](https://github.com/mojaloop/central-ledger/commit/fb35f0374264c8d23673e04db86ca72130271652))

### [19.8.6](https://github.com/mojaloop/central-ledger/compare/v19.8.5...v19.8.6) (2025-09-03)


### Chore

* add lock test and bump deps ([#1201](https://github.com/mojaloop/central-ledger/issues/1201)) ([a2ab936](https://github.com/mojaloop/central-ledger/commit/a2ab936c630e974948737f7db43d33670f4f7754))
* **sbom:** update sbom [skip ci] ([2b9e290](https://github.com/mojaloop/central-ledger/commit/2b9e290c70270a8ebcbb13cc07b77a36f5eb2737))

### [19.8.5](https://github.com/mojaloop/central-ledger/compare/v19.8.4...v19.8.5) (2025-09-02)


### Bug Fixes

* use the fixed cs-shared ([#1202](https://github.com/mojaloop/central-ledger/issues/1202)) ([a42965a](https://github.com/mojaloop/central-ledger/commit/a42965a59df5cdcb85e21338498f65f1f19bea0f))


### Chore

* **sbom:** update sbom [skip ci] ([0078990](https://github.com/mojaloop/central-ledger/commit/007899010c1861b215e2b5ad4445bc5e1d241d02))

### [19.8.4](https://github.com/mojaloop/central-ledger/compare/v19.8.3...v19.8.4) (2025-08-29)


### Bug Fixes

* addEndpoint deadlock ([#1200](https://github.com/mojaloop/central-ledger/issues/1200)) ([eb7d63e](https://github.com/mojaloop/central-ledger/commit/eb7d63eb3218a66a0636f48f4f911675970d95ce))


### Chore

* **sbom:** update sbom [skip ci] ([85e4188](https://github.com/mojaloop/central-ledger/commit/85e41881160de7f66023fb7f67b9d3e6fbd60b31))

### [19.8.3](https://github.com/mojaloop/central-ledger/compare/v19.8.2...v19.8.3) (2025-07-27)


### Chore

* update orb version ([#1199](https://github.com/mojaloop/central-ledger/issues/1199)) ([1ba6ffd](https://github.com/mojaloop/central-ledger/commit/1ba6ffd2e4e6e373df5333476534e9464c81445b))

### [19.8.2](https://github.com/mojaloop/central-ledger/compare/v19.8.1...v19.8.2) (2025-07-24)


### Chore

* fix vuls ([#1198](https://github.com/mojaloop/central-ledger/issues/1198)) ([556290f](https://github.com/mojaloop/central-ledger/commit/556290f9e4a8f1d446333ee25686179625d6f733))

### [19.8.1](https://github.com/mojaloop/central-ledger/compare/v19.8.0...v19.8.1) (2025-07-23)


### Chore

* fix vul and update deps ([#1197](https://github.com/mojaloop/central-ledger/issues/1197)) ([b1000a1](https://github.com/mojaloop/central-ledger/commit/b1000a1dc373a81d50d9175577bfd882f2353ef0))

## [19.8.0](https://github.com/mojaloop/central-ledger/compare/v19.7.4...v19.8.0) (2025-07-17)


### Features

* additional db options in config ([#1188](https://github.com/mojaloop/central-ledger/issues/1188)) ([ad9909b](https://github.com/mojaloop/central-ledger/commit/ad9909bb9b6c38318ba61b689adcf5356cad1d9a))

### [19.7.4](https://github.com/mojaloop/central-ledger/compare/v19.7.3...v19.7.4) (2025-07-14)


### Chore

* use mysql2 dialect ([#1191](https://github.com/mojaloop/central-ledger/issues/1191)) ([4e459e6](https://github.com/mojaloop/central-ledger/commit/4e459e6bf5ad143beeed456ba241a6306d36df07))

### [19.7.3](https://github.com/mojaloop/central-ledger/compare/v19.7.0...v19.7.3) (2025-07-11)


### Bug Fixes

* **knex:** switch to mysql2 client and update version for mysql v8 auth compatibility ([#1189](https://github.com/mojaloop/central-ledger/issues/1189)) ([c4ebf7b](https://github.com/mojaloop/central-ledger/commit/c4ebf7b7cbd461e5d1fe7fad39507b00aef8dbeb))
* revert breaking commit and update dependencies ([#1190](https://github.com/mojaloop/central-ledger/issues/1190)) ([cc28663](https://github.com/mojaloop/central-ledger/commit/cc28663455d096210d79f6519fccdb64fd71b313)), closes [#1189](https://github.com/mojaloop/central-ledger/issues/1189)


### Chore

* bump stream for more health check ([#1187](https://github.com/mojaloop/central-ledger/issues/1187)) ([a6b5f16](https://github.com/mojaloop/central-ledger/commit/a6b5f1609ed21331fd94ed7f92e64b5da853f783))

### [19.7.2](https://github.com/mojaloop/central-ledger/compare/v19.7.0...v19.7.2) (2025-07-11)


### Chore

* **release:** 19.7.1 [skip ci] ([ea3b0ea](https://github.com/mojaloop/central-ledger/commit/ea3b0ea4be97864645cf6d3aab67ee2aa8a4038d))
* update deps ([18837ac](https://github.com/mojaloop/central-ledger/commit/18837ac8439c0a422fff8e7cb03c3ff87589b7f9))

### [19.7.1](https://github.com/mojaloop/central-ledger/compare/v19.7.0...v19.7.1) (2025-07-11)


### Chore

* update deps ([18837ac](https://github.com/mojaloop/central-ledger/commit/18837ac8439c0a422fff8e7cb03c3ff87589b7f9))

## [19.7.0](https://github.com/mojaloop/central-ledger/compare/v19.6.3...v19.7.0) (2025-07-07)


### Features

* **csi-1604:** moved distLock to central-services-shared ([#1185](https://github.com/mojaloop/central-ledger/issues/1185)) ([a715a6a](https://github.com/mojaloop/central-ledger/commit/a715a6a1e5c88e437149718532247706af1ed09a))

### [19.6.3](https://github.com/mojaloop/central-ledger/compare/v19.6.2...v19.6.3) (2025-06-26)


### Bug Fixes

* **csi-1510:** fixed misleading log ([#1183](https://github.com/mojaloop/central-ledger/issues/1183)) ([c46d2ec](https://github.com/mojaloop/central-ledger/commit/c46d2ec094b6c2ab0b5a64f5a433fe93c8d572e4))

### [19.6.2](https://github.com/mojaloop/central-ledger/compare/v19.6.1...v19.6.2) (2025-06-25)


### Bug Fixes

* **csi-1510:** fixed issue with DIST_LOCK config ([#1182](https://github.com/mojaloop/central-ledger/issues/1182)) ([ed330a7](https://github.com/mojaloop/central-ledger/commit/ed330a74e940935e21582a68188c59f0f97ae54e))

### [19.6.1](https://github.com/mojaloop/central-ledger/compare/v19.6.0...v19.6.1) (2025-06-25)


### Bug Fixes

* **csi-1510:** fixed issue with DIST_LOCK config ([#1181](https://github.com/mojaloop/central-ledger/issues/1181)) ([705e169](https://github.com/mojaloop/central-ledger/commit/705e1690b936ce1c5a0dfbfed3de2359e61567a0))

## [19.6.0](https://github.com/mojaloop/central-ledger/compare/v19.5.6...v19.6.0) (2025-06-25)


### Features

* **csi-1510:** timeout handler distributed lock ([#1172](https://github.com/mojaloop/central-ledger/issues/1172)) ([747fda1](https://github.com/mojaloop/central-ledger/commit/747fda1ddea6fe91c660b89ace2d5764870b7fe2)), closes [#1180](https://github.com/mojaloop/central-ledger/issues/1180)


### Chore

* **sbom:** update sbom [skip ci] ([b57615c](https://github.com/mojaloop/central-ledger/commit/b57615c6bbe773934ff6bcf99bd3b497a7155186))

### [19.5.6](https://github.com/mojaloop/central-ledger/compare/v19.5.5...v19.5.6) (2025-06-19)


### Chore

* update orb version ([#1179](https://github.com/mojaloop/central-ledger/issues/1179)) ([30b6c11](https://github.com/mojaloop/central-ledger/commit/30b6c1195918fb7310a3b75a3b54f9be2fa3c1a3))

### [19.5.5](https://github.com/mojaloop/central-ledger/compare/v19.5.4...v19.5.5) (2025-06-13)


### Chore

* **sbom:** add initial sbom ([#1177](https://github.com/mojaloop/central-ledger/issues/1177)) ([bac8abb](https://github.com/mojaloop/central-ledger/commit/bac8abb756c9360cac4b371b6e23c68773791cb9))
* **sbom:** update sbom-v19.5.4.csv [skip ci] ([c70b49b](https://github.com/mojaloop/central-ledger/commit/c70b49b4762296d92821cce99416ab2356e2e446))

### [19.5.4](https://github.com/mojaloop/central-ledger/compare/v19.5.3...v19.5.4) (2025-06-12)


### Chore

* bump deps ([#1176](https://github.com/mojaloop/central-ledger/issues/1176)) ([b10d81c](https://github.com/mojaloop/central-ledger/commit/b10d81cfa283dabc5b5824b4bafa6c75fef2aed8))

### [19.5.3](https://github.com/mojaloop/central-ledger/compare/v19.5.2...v19.5.3) (2025-06-11)


### Bug Fixes

* **csi-1538:** fix issue with broker reporting OK when kafka is disconnected ([#1173](https://github.com/mojaloop/central-ledger/issues/1173)) ([32c7f7a](https://github.com/mojaloop/central-ledger/commit/32c7f7a7db3ceefce49643ba0847f8063215d9f6))

### [19.5.2](https://github.com/mojaloop/central-ledger/compare/v19.5.1...v19.5.2) (2025-06-02)


### Chore

* update check to account for false instead of just errors ([#1171](https://github.com/mojaloop/central-ledger/issues/1171)) ([ae18fcd](https://github.com/mojaloop/central-ledger/commit/ae18fcd6cf7865088a3a5388295a5dfb089d2ad2))

### [19.5.1](https://github.com/mojaloop/central-ledger/compare/v19.5.0...v19.5.1) (2025-05-28)


### Bug Fixes

* new orb version to fix docker issue ([#1169](https://github.com/mojaloop/central-ledger/issues/1169)) ([726a4ee](https://github.com/mojaloop/central-ledger/commit/726a4ee68dd7bb328c46dddfbda321b6c6ec3e89))

## [19.5.0](https://github.com/mojaloop/central-ledger/compare/v19.4.4...v19.5.0) (2025-05-27)


### Features

* bump up node to v22.15.1 ([#1168](https://github.com/mojaloop/central-ledger/issues/1168)) ([11ba0e0](https://github.com/mojaloop/central-ledger/commit/11ba0e0ee2b98413e13687791321eb9f02ba8a09))

### [19.4.4](https://github.com/mojaloop/central-ledger/compare/v19.4.3...v19.4.4) (2025-04-10)


### Bug Fixes

* preserve trace context during batch handling ([#1165](https://github.com/mojaloop/central-ledger/issues/1165)) ([972df11](https://github.com/mojaloop/central-ledger/commit/972df11b7838748ecb362a1d797be601949f762b))

### [19.4.3](https://github.com/mojaloop/central-ledger/compare/v19.4.2...v19.4.3) (2025-04-07)


### Bug Fixes

* migration script fix for updating existing databases ([#1163](https://github.com/mojaloop/central-ledger/issues/1163)) ([5f40ad5](https://github.com/mojaloop/central-ledger/commit/5f40ad52e603dd13fcb844568646476bf1adeb3a))

### [19.4.2](https://github.com/mojaloop/central-ledger/compare/v19.4.1...v19.4.2) (2025-04-07)


### Bug Fixes

* preserve trace context during batch handling ([#1164](https://github.com/mojaloop/central-ledger/issues/1164)) ([ebfadc7](https://github.com/mojaloop/central-ledger/commit/ebfadc7dc604c5e7da51b0a097e500acf06acf88))

### [19.4.1](https://github.com/mojaloop/central-ledger/compare/v19.4.0...v19.4.1) (2025-04-01)


### Bug Fixes

* use context logger ([#1162](https://github.com/mojaloop/central-ledger/issues/1162)) ([6776926](https://github.com/mojaloop/central-ledger/commit/6776926a895294ec310c7b467d14caae635a1bb4))

## [19.4.0](https://github.com/mojaloop/central-ledger/compare/v19.3.0...v19.4.0) (2025-03-26)


### Features

* update dependencies to latest versions ([#1161](https://github.com/mojaloop/central-ledger/issues/1161)) ([31d67cf](https://github.com/mojaloop/central-ledger/commit/31d67cfd627dd40da9f21de49ee4e01ae12a46fa))

## [19.3.0](https://github.com/mojaloop/central-ledger/compare/v19.2.0...v19.3.0) (2025-03-18)


### Features

* rethrow with context ([#1160](https://github.com/mojaloop/central-ledger/issues/1160)) ([fb20c8f](https://github.com/mojaloop/central-ledger/commit/fb20c8f96a0a15ff3f028af276889ce7d438a178))

## [19.2.0](https://github.com/mojaloop/central-ledger/compare/v19.1.3...v19.2.0) (2025-03-13)


### Features

* **mojaloop/#4077:** add batch size range validation ([#1159](https://github.com/mojaloop/central-ledger/issues/1159)) ([a0475d1](https://github.com/mojaloop/central-ledger/commit/a0475d1199bb88cd3aba1d1ef916c7ebee9b7eca)), closes [mojaloop/#4077](https://github.com/mojaloop/project/issues/4077)

### [19.1.3](https://github.com/mojaloop/central-ledger/compare/v19.1.2...v19.1.3) (2025-03-06)


### Build System

* configure grype image scan ([#1158](https://github.com/mojaloop/central-ledger/issues/1158)) ([98d2a17](https://github.com/mojaloop/central-ledger/commit/98d2a175d871a0bd16aba3c8ee8568f2ce5dc693))

### [19.1.2](https://github.com/mojaloop/central-ledger/compare/v19.1.1...v19.1.2) (2025-03-05)


### Chore

* add indexes ([#1157](https://github.com/mojaloop/central-ledger/issues/1157)) ([fb74c0d](https://github.com/mojaloop/central-ledger/commit/fb74c0d2a92c11a39775c2e0961c539f37e60b6f))

### [19.1.1](https://github.com/mojaloop/central-ledger/compare/v19.1.0...v19.1.1) (2025-02-25)


### Chore

* maintenance updates ([#1155](https://github.com/mojaloop/central-ledger/issues/1155)) ([791063b](https://github.com/mojaloop/central-ledger/commit/791063bef8650e90afa2593974ac559b5fef038a))

## [19.1.0](https://github.com/mojaloop/central-ledger/compare/v19.0.7...v19.1.0) (2025-02-23)


### Features

* **csi-1161:** enabled otel for kafka ([#1154](https://github.com/mojaloop/central-ledger/issues/1154)) ([1429c75](https://github.com/mojaloop/central-ledger/commit/1429c75a8e1867a789224d44a562b6821b8b31c0))

### [19.0.7](https://github.com/mojaloop/central-ledger/compare/v19.0.6...v19.0.7) (2025-02-04)


### Chore

* update build orb to version 1.0.50 and add context to workflow ([#1153](https://github.com/mojaloop/central-ledger/issues/1153)) ([69fe73f](https://github.com/mojaloop/central-ledger/commit/69fe73f92ccd05625893f7c4352fb4df283e95ab))

### [19.0.6](https://github.com/mojaloop/central-ledger/compare/v19.0.5...v19.0.6) (2025-01-28)


### Chore

* dependency update ([#1152](https://github.com/mojaloop/central-ledger/issues/1152)) ([eecd8b5](https://github.com/mojaloop/central-ledger/commit/eecd8b588178ec91e9c5889fdcc820442d8df403))

### [19.0.5](https://github.com/mojaloop/central-ledger/compare/v19.0.4...v19.0.5) (2025-01-22)


### Bug Fixes

* **csi-1130:** funds-out transferid regex ([#1150](https://github.com/mojaloop/central-ledger/issues/1150)) ([2e672ad](https://github.com/mojaloop/central-ledger/commit/2e672add79f2d275690fe44c5ce58cbe73d8a6a8))

### [19.0.4](https://github.com/mojaloop/central-ledger/compare/v19.0.3...v19.0.4) (2025-01-21)


### Chore

* dep updates pi26 ([#1148](https://github.com/mojaloop/central-ledger/issues/1148)) ([663ce65](https://github.com/mojaloop/central-ledger/commit/663ce655ffcc93445e2ee723397f08230b2c521a))

### [19.0.3](https://github.com/mojaloop/central-ledger/compare/v19.0.2...v19.0.3) (2025-01-20)


### Chore

* fix funds out ([#1147](https://github.com/mojaloop/central-ledger/issues/1147)) ([cb274af](https://github.com/mojaloop/central-ledger/commit/cb274af75c4364fa01576368ac88071489fc73a4))

### [19.0.2](https://github.com/mojaloop/central-ledger/compare/v19.0.1...v19.0.2) (2025-01-20)


### Chore

* address follow up iso comments ([#1145](https://github.com/mojaloop/central-ledger/issues/1145)) ([adcfc91](https://github.com/mojaloop/central-ledger/commit/adcfc91d17cbde2bd280eb47a7cd5f1f129a92e8))

### [19.0.1](https://github.com/mojaloop/central-ledger/compare/v19.0.0...v19.0.1) (2025-01-20)


### Chore

* add missing dependency ([#1146](https://github.com/mojaloop/central-ledger/issues/1146)) ([4696023](https://github.com/mojaloop/central-ledger/commit/4696023ed6638539ed2af681d97aebb7e56756d2))

## [19.0.0](https://github.com/mojaloop/central-ledger/compare/v18.0.1...v19.0.0) (2025-01-19)


### ⚠ BREAKING CHANGES

* add iso 20022 compatibility (#1142)

### Features

* add iso 20022 compatibility ([#1142](https://github.com/mojaloop/central-ledger/issues/1142)) ([04fccc0](https://github.com/mojaloop/central-ledger/commit/04fccc0d96e0caac7e1d8c6c23c650660dea1299)), closes [#988](https://github.com/mojaloop/central-ledger/issues/988) [#989](https://github.com/mojaloop/central-ledger/issues/989) [#986](https://github.com/mojaloop/central-ledger/issues/986) [mojaloop/#3689](https://github.com/mojaloop/project/issues/3689)

### [18.0.1](https://github.com/mojaloop/central-ledger/compare/v18.0.0...v18.0.1) (2025-01-10)


### Chore

* fix vulnerabilities, update deps, clean audit ([#1143](https://github.com/mojaloop/central-ledger/issues/1143)) ([bc0ddc7](https://github.com/mojaloop/central-ledger/commit/bc0ddc7dad22327fb464302060e5b392ae508741))

## [18.0.0](https://github.com/mojaloop/central-ledger/compare/v17.7.8...v18.0.0) (2024-12-20)


### ⚠ BREAKING CHANGES

* fx and interscheme implementation (#1058)

### Features

* fx and interscheme implementation ([#1058](https://github.com/mojaloop/central-ledger/issues/1058)) ([aece4c7](https://github.com/mojaloop/central-ledger/commit/aece4c7df3ec2ef277f21af8c8ed32548a1a4308)), closes [#988](https://github.com/mojaloop/central-ledger/issues/988) [#989](https://github.com/mojaloop/central-ledger/issues/989) [#986](https://github.com/mojaloop/central-ledger/issues/986) [mojaloop/#3689](https://github.com/mojaloop/project/issues/3689)

### [17.7.8](https://github.com/mojaloop/central-ledger/compare/v17.7.7...v17.7.8) (2024-06-14)


### Chore

* dependency updates and clean up audit exceptions ([#1053](https://github.com/mojaloop/central-ledger/issues/1053)) ([3362906](https://github.com/mojaloop/central-ledger/commit/33629066e0f4949fafd572d2dc32868e312c564a))

### [17.7.7](https://github.com/mojaloop/central-ledger/compare/v17.7.6...v17.7.7) (2024-06-07)


### Chore

* updates to fix ajv vulns ([#1049](https://github.com/mojaloop/central-ledger/issues/1049)) ([6e64d28](https://github.com/mojaloop/central-ledger/commit/6e64d287be51b40e98d6ae6cefc712c5228f42f5))

### [17.7.6](https://github.com/mojaloop/central-ledger/compare/v17.7.5...v17.7.6) (2024-06-07)


### Chore

* dependency updates, cs shared ([#1048](https://github.com/mojaloop/central-ledger/issues/1048)) ([5844ee0](https://github.com/mojaloop/central-ledger/commit/5844ee0720a861da27f33649aff62be37fcdfaca))

### [17.7.5](https://github.com/mojaloop/central-ledger/compare/v17.7.4...v17.7.5) (2024-06-06)


### Chore

* dependency updates, overrides ([#1047](https://github.com/mojaloop/central-ledger/issues/1047)) ([8bd1dcd](https://github.com/mojaloop/central-ledger/commit/8bd1dcd43e9730af087a96f845cde5e7454c1a4a))

### [17.7.4](https://github.com/mojaloop/central-ledger/compare/v17.7.3...v17.7.4) (2024-06-06)


### Chore

* more dep updates to fix dependabot alerts ([#1046](https://github.com/mojaloop/central-ledger/issues/1046)) ([1ab8aa9](https://github.com/mojaloop/central-ledger/commit/1ab8aa9d0401d9019968d908774d6e19ca94374e))

### [17.7.3](https://github.com/mojaloop/central-ledger/compare/v17.7.2...v17.7.3) (2024-06-05)


### Chore

* dependency upgrades and one migration  ([#1045](https://github.com/mojaloop/central-ledger/issues/1045)) ([3a94cdf](https://github.com/mojaloop/central-ledger/commit/3a94cdf0eafc6e9b53d796357b68c6d82eaa5277))

### [17.7.2](https://github.com/mojaloop/central-ledger/compare/v17.7.1...v17.7.2) (2024-06-04)


### Chore

* dependency updates to address dependabot alerts ([#1044](https://github.com/mojaloop/central-ledger/issues/1044)) ([d6bb4b9](https://github.com/mojaloop/central-ledger/commit/d6bb4b912d24f07f21822cc8079338146e0f0be6))

### [17.7.1](https://github.com/mojaloop/central-ledger/compare/v17.7.0...v17.7.1) (2024-06-04)


### Chore

* "revert feat: extend admin api to support proxy participants ([#1038](https://github.com/mojaloop/central-ledger/issues/1038))" ([#1042](https://github.com/mojaloop/central-ledger/issues/1042)) ([182142e](https://github.com/mojaloop/central-ledger/commit/182142ee76231ac4899b910c8ea2673997056b6e))
* dependency updates to use latest libraries with patches ([#1040](https://github.com/mojaloop/central-ledger/issues/1040)) ([dc672ae](https://github.com/mojaloop/central-ledger/commit/dc672ae8554732a3d9920ef45fc122fa85522488))

## [17.7.0](https://github.com/mojaloop/central-ledger/compare/v17.6.2...v17.7.0) (2024-05-31)


### Features

* extend admin api to support proxy participants ([#1038](https://github.com/mojaloop/central-ledger/issues/1038)) ([5316df3](https://github.com/mojaloop/central-ledger/commit/5316df3817c2f1066c116bfec64ac2cef1fe5d64))

### [17.6.2](https://github.com/mojaloop/central-ledger/compare/v17.6.1...v17.6.2) (2024-04-30)


### Tests

* added transferFulfilReject.end() ([#1028](https://github.com/mojaloop/central-ledger/issues/1028)) ([e32cb9b](https://github.com/mojaloop/central-ledger/commit/e32cb9bb23e2c09e4738b50e1041309107c875eb))

### [17.6.1](https://github.com/mojaloop/central-ledger/compare/v17.6.0...v17.6.1) (2024-03-28)


### Bug Fixes

* cluster performance testing issues ([#996](https://github.com/mojaloop/central-ledger/issues/996)) ([6bc8aeb](https://github.com/mojaloop/central-ledger/commit/6bc8aebef5d4e4e5ec3072d7450f5cac2199800d))


### Tests

* fix disconnect errors ([#998](https://github.com/mojaloop/central-ledger/issues/998)) ([34f5418](https://github.com/mojaloop/central-ledger/commit/34f54188caaafffab51044a1b5e113b92eb9f53c))

## [17.6.0](https://github.com/mojaloop/central-ledger/compare/v17.5.0...v17.6.0) (2023-12-20)


### Features

* **mojaloop/#3524:** add reserve action to fulfil logic ([#992](https://github.com/mojaloop/central-ledger/issues/992)) ([eb82c33](https://github.com/mojaloop/central-ledger/commit/eb82c33c0572214a73930d8357102928c59e016f)), closes [mojaloop/#3524](https://github.com/mojaloop/project/issues/3524)

## [17.5.0](https://github.com/mojaloop/central-ledger/compare/v17.4.1...v17.5.0) (2023-12-13)


### Features

* **mojaloop/#3524:** add position fulfil to binprocessor ([#990](https://github.com/mojaloop/central-ledger/issues/990)) ([dddedf6](https://github.com/mojaloop/central-ledger/commit/dddedf6adc03b441dcdc177f51d3850b79cfb144)), closes [mojaloop/#3524](https://github.com/mojaloop/project/issues/3524)

### [17.4.1](https://github.com/mojaloop/central-ledger/compare/v17.4.0...v17.4.1) (2023-12-05)


### Tests

* fix local integration testing ([#991](https://github.com/mojaloop/central-ledger/issues/991)) ([2244d8e](https://github.com/mojaloop/central-ledger/commit/2244d8e6bfb65ce88bc471e53ac5b180dd1f2bb0)), closes [#970](https://github.com/mojaloop/central-ledger/issues/970)

## [17.4.0](https://github.com/mojaloop/central-ledger/compare/v17.3.2...v17.4.0) (2023-12-05)


### Features

* **mojaloop/#3636:** batching implementation for position prepare messages ([#968](https://github.com/mojaloop/central-ledger/issues/968)) ([538616d](https://github.com/mojaloop/central-ledger/commit/538616d4718d5601251357c7ef24199607b630f7)), closes [mojaloop/#3636](https://github.com/mojaloop/project/issues/3636)

### [17.3.2](https://github.com/mojaloop/central-ledger/compare/v17.3.1...v17.3.2) (2023-11-06)


### Bug Fixes

* **mojaloop/#3615:** upgrade dependencies ([#985](https://github.com/mojaloop/central-ledger/issues/985)) ([ef69daf](https://github.com/mojaloop/central-ledger/commit/ef69dafc12e85c89aa97eb67dec148c4f2cceb4f)), closes [mojaloop/#3615](https://github.com/mojaloop/project/issues/3615)

### [17.3.1](https://github.com/mojaloop/central-ledger/compare/v17.3.0...v17.3.1) (2023-11-01)


### Chore

* remove uuid4 ([#976](https://github.com/mojaloop/central-ledger/issues/976)) ([da9dbaf](https://github.com/mojaloop/central-ledger/commit/da9dbafaccc22317609ef278eb0d0bdec6eb938a))

## [17.3.0](https://github.com/mojaloop/central-ledger/compare/v17.2.1...v17.3.0) (2023-10-27)


### Bug Fixes

* **mojaloop/#3533:** helm v15.2.0-rc fixes ([#982](https://github.com/mojaloop/central-ledger/issues/982)) ([c232750](https://github.com/mojaloop/central-ledger/commit/c232750f8d0608d6d1f897a45eafb3c7bc00111b)), closes [mojaloop/#3580](https://github.com/mojaloop/project/issues/3580)

### [17.2.1](https://github.com/mojaloop/central-ledger/compare/v17.2.0...v17.2.1) (2023-10-02)


### Bug Fixes

* **mojaloop/#3529:** fix high latency  ([#981](https://github.com/mojaloop/central-ledger/issues/981)) ([54f89d7](https://github.com/mojaloop/central-ledger/commit/54f89d7132b253070f81f4dd0462267f6a6800e2))

## [17.2.0](https://github.com/mojaloop/central-ledger/compare/v17.1.2...v17.2.0) (2023-09-07)


### Features

* **mojaloop/#3519:** add topic name override config map logic ([#969](https://github.com/mojaloop/central-ledger/issues/969)) ([b99d091](https://github.com/mojaloop/central-ledger/commit/b99d09129f328aab60e4059035be4d263ecd9f98)), closes [mojaloop/#3519](https://github.com/mojaloop/project/issues/3519)

### [17.1.2](https://github.com/mojaloop/central-ledger/compare/v17.1.1...v17.1.2) (2023-09-06)


### Chore

* **mojaloop/#3518:** update database lib ([#967](https://github.com/mojaloop/central-ledger/issues/967)) ([8da550a](https://github.com/mojaloop/central-ledger/commit/8da550a4cf3bd82dc6903a9883c3e74d4b182c5a)), closes [mojaloop/#3518](https://github.com/mojaloop/project/issues/3518)

### [17.1.1](https://github.com/mojaloop/central-ledger/compare/v17.1.0...v17.1.1) (2023-09-04)


### Bug Fixes

* **mojaloop/#3474:** correct caching TTL and upgrade library ([#966](https://github.com/mojaloop/central-ledger/issues/966)) ([b24497e](https://github.com/mojaloop/central-ledger/commit/b24497eaeaf7b8bfb0531ed5692576b5319076ad)), closes [mojaloop/#3474](https://github.com/mojaloop/project/issues/3474)

## [17.1.0](https://github.com/mojaloop/central-ledger/compare/v17.0.5...v17.1.0) (2023-09-04)


### Features

* **mojaloop/#3498:** alter message keys for prepare, fulfil and timeout ([#965](https://github.com/mojaloop/central-ledger/issues/965)) ([db3e3b2](https://github.com/mojaloop/central-ledger/commit/db3e3b2f0450f1093f1f20eb4f49b4f4de53ddd0)), closes [mojaloop/#3498](https://github.com/mojaloop/project/issues/3498)

### [17.0.5](https://github.com/mojaloop/central-ledger/compare/v17.0.4...v17.0.5) (2023-09-04)


### Bug Fixes

* json stringify on every response ([#961](https://github.com/mojaloop/central-ledger/issues/961)) ([6798bfd](https://github.com/mojaloop/central-ledger/commit/6798bfda51be18c2d44c22e10ef67bc76c8b2195))

### [17.0.4](https://github.com/mojaloop/central-ledger/compare/v17.0.3...v17.0.4) (2023-09-04)


### Chore

* **mojaloop/#3433:** nodejs upgrade ([#964](https://github.com/mojaloop/central-ledger/issues/964)) ([1ed817a](https://github.com/mojaloop/central-ledger/commit/1ed817ac1b9f70b558fa81dfc355a439168e0b26)), closes [mojaloop/#3433](https://github.com/mojaloop/project/issues/3433)

### [17.0.3](https://github.com/mojaloop/central-ledger/compare/v17.0.2...v17.0.3) (2023-03-29)


### Bug Fixes

* removed connection string for mongodb being logged to log ([#952](https://github.com/mojaloop/central-ledger/issues/952)) ([c3c45b9](https://github.com/mojaloop/central-ledger/commit/c3c45b99939964a1aefd6bc4f6020312bb204867))

### [17.0.2](https://github.com/mojaloop/central-ledger/compare/v17.0.1...v17.0.2) (2023-03-29)


### Bug Fixes

* **mojaloop/#3254:** mongoDB connection uRI failing when auth details contain special chars ([#951](https://github.com/mojaloop/central-ledger/issues/951)) ([48d1a05](https://github.com/mojaloop/central-ledger/commit/48d1a05be24618603603ffa66f6a3247d1de766e)), closes [mojaloop/#3254](https://github.com/mojaloop/project/issues/3254)

### [17.0.1](https://github.com/mojaloop/central-ledger/compare/v17.0.0...v17.0.1) (2023-03-02)


### Bug Fixes

* **mojaloop/#3152:** initial open settlementWindow is failing on clean install ([#946](https://github.com/mojaloop/central-ledger/issues/946)) ([111d393](https://github.com/mojaloop/central-ledger/commit/111d3935d113f2a50a4188ce4375e7706ceba08c)), closes [mojaloop/#3152](https://github.com/mojaloop/project/issues/3152)

## [17.0.0](https://github.com/mojaloop/central-ledger/compare/v16.4.0...v17.0.0) (2023-02-23)


### ⚠ BREAKING CHANGES

* **mojaloop/#3129:** seperate mongodb uri config (#945)

### Features

* **mojaloop/#3129:** seperate mongodb uri config ([#945](https://github.com/mojaloop/central-ledger/issues/945)) ([fc34231](https://github.com/mojaloop/central-ledger/commit/fc34231f8d4219502bb64aadf788a2ad874bb1d7)), closes [mojaloop/#3129](https://github.com/mojaloop/project/issues/3129)


### Bug Fixes

* **mojaloop/#3096:** unable to upgrade knex dependency on centralLedger ([#939](https://github.com/mojaloop/central-ledger/issues/939)) ([c376af8](https://github.com/mojaloop/central-ledger/commit/c376af89a2e4a90e53e07136685e2e694851e9a0)), closes [mojaloop/#3096](https://github.com/mojaloop/project/issues/3096)

## [16.4.0](https://github.com/mojaloop/central-ledger/compare/v16.3.3...v16.4.0) (2023-01-27)


### Features

* **mojaloop/#3078:** get /trans callback is wrong for exp trans ([#938](https://github.com/mojaloop/central-ledger/issues/938)) ([70bdf18](https://github.com/mojaloop/central-ledger/commit/70bdf18c45fd7dd9fcc8a4e91a8b5a1e83f7c5d8)), closes [mojaloop/#3078](https://github.com/mojaloop/project/issues/3078)

### [16.3.3](https://github.com/mojaloop/central-ledger/compare/v16.3.2...v16.3.3) (2022-12-12)


### Bug Fixes

* **mojaloop/#2644:** missing error-code for the transfer in the central-ledger db ([#929](https://github.com/mojaloop/central-ledger/issues/929)) ([7e49456](https://github.com/mojaloop/central-ledger/commit/7e4945614224f4887cb0abd956faf51b804e3873)), closes [mojaloop/#2644](https://github.com/mojaloop/project/issues/2644)

### [16.3.2](https://github.com/mojaloop/central-ledger/compare/v16.3.1...v16.3.2) (2022-11-24)


### Bug Fixes

* **mojaloop/#3020:** add checks for when mongodb is disabled  ([#927](https://github.com/mojaloop/central-ledger/issues/927)) ([7461d9b](https://github.com/mojaloop/central-ledger/commit/7461d9bcd4341fbb37f32f42684108acef9ba0f4)), closes [mojaloop/#3020](https://github.com/mojaloop/project/issues/3020)

### [16.3.1](https://github.com/mojaloop/central-ledger/compare/v16.3.0...v16.3.1) (2022-11-21)


### Bug Fixes

* **mojaloop/#3024:** post /bulkTransfers from Switch to PayeeFSP to use Switch as fspiop-source ([#926](https://github.com/mojaloop/central-ledger/issues/926)) ([bce2a23](https://github.com/mojaloop/central-ledger/commit/bce2a23b0e130f3ae3037ae5a31379237468fd23)), closes [mojaloop/#3024](https://github.com/mojaloop/project/issues/3024)

## [16.3.0](https://github.com/mojaloop/central-ledger/compare/v16.2.0...v16.3.0) (2022-09-08)


### Features

* **mojaloop/#2880:** simplify liquidity cover check and fix issue with validation (for main) ([#918](https://github.com/mojaloop/central-ledger/issues/918)) ([825faf7](https://github.com/mojaloop/central-ledger/commit/825faf7c1c918b12eddedeb97eea0a2d563457e4))

## [16.2.0](https://github.com/mojaloop/central-ledger/compare/v16.1.0...v16.2.0) (2022-08-15)


### Features

* **mojaloop/#2801:** add fulfil timestamp validation and more error handling ([#916](https://github.com/mojaloop/central-ledger/issues/916)) ([336a0a2](https://github.com/mojaloop/central-ledger/commit/336a0a27e908eedeb0dcf8b171ad8c0edfb4c3d8)), closes [mojaloop/#2801](https://github.com/mojaloop/project/issues/2801)

## [16.1.0](https://github.com/mojaloop/central-ledger/compare/v16.0.0...v16.1.0) (2022-08-11)


### Bug Fixes

* **mojaloop/#2796:** duplicate transaction not getting callback for post /bulkTransfers (not forked) ([#915](https://github.com/mojaloop/central-ledger/issues/915)) ([e520aa5](https://github.com/mojaloop/central-ledger/commit/e520aa5c5e748a051534f69f5734918f0e02f379)), closes [mojaloop/#2796](https://github.com/mojaloop/project/issues/2796)

## [16.0.0](https://github.com/mojaloop/central-ledger/compare/v15.2.0...v16.0.0) (2022-08-05)


### ⚠ BREAKING CHANGES

* rework bulk handler validation  (#913)

### Refactors

* rework bulk handler validation  ([#913](https://github.com/mojaloop/central-ledger/issues/913)) ([38d29fd](https://github.com/mojaloop/central-ledger/commit/38d29fde13128fa656b6a3cfd71c05ba52b92994))

## [15.2.0](https://github.com/mojaloop/central-ledger/compare/v15.1.3...v15.2.0) (2022-08-01)


### Features

* add bulk error handling notification callbacks ([#911](https://github.com/mojaloop/central-ledger/issues/911)) ([9ac6e1a](https://github.com/mojaloop/central-ledger/commit/9ac6e1afe3a72cbad0c1b5fc2a7a559d6435ce63))

### [15.1.3](https://github.com/mojaloop/central-ledger/compare/v15.1.2...v15.1.3) (2022-07-12)


### Chore

* add ci to publish npm package ([#909](https://github.com/mojaloop/central-ledger/issues/909)) ([f0ac068](https://github.com/mojaloop/central-ledger/commit/f0ac068d1f689a650ac80cf9d8806dec1c64c59b))
* fixed typo ([140ebdf](https://github.com/mojaloop/central-ledger/commit/140ebdfa7a8c0a36fb147191017b8714dc121a95))
* updates to readme for header badges [skip ci] ([#910](https://github.com/mojaloop/central-ledger/issues/910)) ([c8b69b3](https://github.com/mojaloop/central-ledger/commit/c8b69b314e08eaa143d9e8a6fdc97b30e7387a5c))

### [15.1.2](https://github.com/mojaloop/central-ledger/compare/v15.1.1...v15.1.2) (2022-07-05)


### Bug Fixes

* **mojaloop/#2810:** timeout evts are being prod for transfers with an int-state of ABORTED_ERROR ([#907](https://github.com/mojaloop/central-ledger/issues/907)) ([e77de0a](https://github.com/mojaloop/central-ledger/commit/e77de0a8e7dd473d3afbb27df464d27ff5ce98a7)), closes [mojaloop/#2810](https://github.com/mojaloop/project/issues/2810)


### Chore

* fix audit-resolve ([4e3a969](https://github.com/mojaloop/central-ledger/commit/4e3a969b9da78760540f375144bf25b347d0a8ae))

### [15.1.1](https://github.com/mojaloop/central-ledger/compare/v15.1.0...v15.1.1) (2022-06-17)


### Bug Fixes

* set ttk func tests as dependency ([#906](https://github.com/mojaloop/central-ledger/issues/906)) ([a146431](https://github.com/mojaloop/central-ledger/commit/a1464312e5b39d564d3b89ad0f055ca54f897df1))

## [15.1.0](https://github.com/mojaloop/central-ledger/compare/v15.0.2...v15.1.0) (2022-06-17)


### Features

* added functonal test pipline to circle-cicd ([#905](https://github.com/mojaloop/central-ledger/issues/905)) ([2dd0dae](https://github.com/mojaloop/central-ledger/commit/2dd0daef7aea4bc3694a21655105e6bd5f7d73db))

### [15.0.2](https://github.com/mojaloop/central-ledger/compare/v15.0.1...v15.0.2) (2022-06-10)


### Bug Fixes

* docker file using ci instead of install ([#904](https://github.com/mojaloop/central-ledger/issues/904)) ([b01f079](https://github.com/mojaloop/central-ledger/commit/b01f0795f3fae5523ebc22ba740a90838c93f4bf))

### [15.0.1](https://github.com/mojaloop/central-ledger/compare/v15.0.0...v15.0.1) (2022-05-26)


### Bug Fixes

* error codes for liquidity and ndc limit check ([#901](https://github.com/mojaloop/central-ledger/issues/901)) ([83a197c](https://github.com/mojaloop/central-ledger/commit/83a197cdded36f71c884104587cd67d2f494ce92))

## [15.0.0](https://github.com/mojaloop/central-ledger/compare/v14.0.0...v15.0.0) (2022-05-26)


### ⚠ BREAKING CHANGES

* **mojaloop/#2092:** Major version bump for node v16 LTS support, re-structuring of project directories to align to core Mojaloop repositories and docker image now uses `/opt/app` instead of `/opt/central-ledger` which will impact config mounts.

### Features

* **mojaloop/#2092:** upgrade nodeJS version for core services ([#902](https://github.com/mojaloop/central-ledger/issues/902)) ([defff30](https://github.com/mojaloop/central-ledger/commit/defff30b2bf29a74a4bb152e5fa4af00ae5b7463)), closes [mojaloop/#2092](https://github.com/mojaloop/project/issues/2092)


### Bug Fixes

* ci publish issue ([#903](https://github.com/mojaloop/central-ledger/issues/903)) ([49b3f06](https://github.com/mojaloop/central-ledger/commit/49b3f06b29a9b1ed52fa7431597bbf6637a99297))

## [14.0.0](https://github.com/mojaloop/central-ledger/compare/v13.16.3...v14.0.0) (2022-05-17)


### ⚠ BREAKING CHANGES

* Transfer will be successful only if the payer has settlement account balance. This is the additional check that has been added in this PR. And also the error message is changed for NDC limit check from `PAYER_FSP_INSUFFICIENT_LIQUIDITY` to `PAYER_LIMIT_ERROR`. Now the error message `PAYER_FSP_INSUFFICIENT_LIQUIDITY` occurs when the payer has insufficient settlement account balance.

### Features

* update liquidity check ([#899](https://github.com/mojaloop/central-ledger/issues/899)) ([2e33a5a](https://github.com/mojaloop/central-ledger/commit/2e33a5a1dc5996d1d2f39a629a17710f8cbd6d69))

### [13.16.3](https://github.com/mojaloop/central-ledger/compare/v13.16.2...v13.16.3) (2022-04-05)


### Bug Fixes

* package.json & package-lock.json to reduce vulnerabilities ([#893](https://github.com/mojaloop/central-ledger/issues/893)) ([4b036a4](https://github.com/mojaloop/central-ledger/commit/4b036a42122ad66e402598b44b29bd96cb85e122))

### [13.16.2](https://github.com/mojaloop/central-ledger/compare/v13.16.1...v13.16.2) (2022-03-30)


### Chore

* updated populateTestData.sh script ([#892](https://github.com/mojaloop/central-ledger/issues/892)) ([df2495b](https://github.com/mojaloop/central-ledger/commit/df2495b6c14da7dbf16bc44d88655a8d54b7024e))

### [13.16.1](https://github.com/mojaloop/central-ledger/compare/v13.16.0...v13.16.1) (2022-03-14)


### Bug Fixes

* **mojaloop/#2719:** post quotes fails when transactionId does not equal transactionRequestId ([#887](https://github.com/mojaloop/central-ledger/issues/887)) ([b9944d1](https://github.com/mojaloop/central-ledger/commit/b9944d15c9486ffd62b968797fb79847a512a6c8)), closes [mojaloop/#2719](https://github.com/mojaloop/project/issues/2719)

## [13.16.0](https://github.com/mojaloop/central-ledger/compare/v13.15.4...v13.16.0) (2022-03-03)


### Features

* **mojaloop/#2704:** core-services support for non-breaking backward api compatibility ([#884](https://github.com/mojaloop/central-ledger/issues/884)) ([02cf7c2](https://github.com/mojaloop/central-ledger/commit/02cf7c25b4071bb44f62271d7e9bdbc8674a1ee7)), closes [mojaloop/#2704](https://github.com/mojaloop/project/issues/2704)

### [13.15.4](https://github.com/mojaloop/central-ledger/compare/v13.15.3...v13.15.4) (2022-02-25)


### Chore

* added more error loggers on bulk prepare ([#882](https://github.com/mojaloop/central-ledger/issues/882)) ([aa7a159](https://github.com/mojaloop/central-ledger/commit/aa7a1594bc6577818f6779e94f770c9150285170))

### [13.15.3](https://github.com/mojaloop/central-ledger/compare/v13.15.2...v13.15.3) (2022-02-25)


### Chore

* added-more-error-loggers-on-bulk-prepare ([#881](https://github.com/mojaloop/central-ledger/issues/881)) ([e212160](https://github.com/mojaloop/central-ledger/commit/e212160874abf71314702f27bef208c0f071b64a))

### [13.15.2](https://github.com/mojaloop/central-ledger/compare/v13.15.1...v13.15.2) (2022-02-25)


### Bug Fixes

* bug fix for the last chore update on bulk handlers ([#880](https://github.com/mojaloop/central-ledger/issues/880)) ([6b3a269](https://github.com/mojaloop/central-ledger/commit/6b3a2695b657c6dff8c79a1fb4447320411eb746))

### [13.15.1](https://github.com/mojaloop/central-ledger/compare/v13.15.0...v13.15.1) (2022-02-23)


### Chore

* minor updates and dependency cleanup ([#879](https://github.com/mojaloop/central-ledger/issues/879)) ([0c9c4bb](https://github.com/mojaloop/central-ledger/commit/0c9c4bba7b4e08562e5e46499070e3e57db6b463))

## [13.15.0](https://github.com/mojaloop/central-ledger/compare/v13.14.6...v13.15.0) (2022-02-22)


### Features

* **mojaloop/project#2556:** implement patch notification for failure scenarios ([#874](https://github.com/mojaloop/central-ledger/issues/874)) ([8b72cfe](https://github.com/mojaloop/central-ledger/commit/8b72cfe41558bf955fd516eba06d921e988d0664)), closes [mojaloop/project#2556](https://github.com/mojaloop/project/issues/2556) [#2697](https://github.com/mojaloop/central-ledger/issues/2697)

### [13.14.6](https://github.com/mojaloop/central-ledger/compare/v13.14.5...v13.14.6) (2021-11-17)


### Chore

* **refactor:** tidy up fulfil handler code ([#870](https://github.com/mojaloop/central-ledger/issues/870)) ([49c1f88](https://github.com/mojaloop/central-ledger/commit/49c1f887d54aea902ba03f15755cd7f32faabaf3))

### [13.14.5](https://github.com/mojaloop/central-ledger/compare/v13.14.4...v13.14.5) (2021-11-11)


### Chore

* update to docker-compose & dependencies ([#871](https://github.com/mojaloop/central-ledger/issues/871)) ([69fc49e](https://github.com/mojaloop/central-ledger/commit/69fc49e32d4768447f980d455b8a462618ba5a75))

### [13.14.4](https://github.com/mojaloop/central-ledger/compare/v13.14.3...v13.14.4) (2021-11-10)


### Bug Fixes

* **#2557:** error notification to payer fsp, header for source having wrong value ([#869](https://github.com/mojaloop/central-ledger/issues/869)) ([472fc12](https://github.com/mojaloop/central-ledger/commit/472fc12763ca53f2ea92093b7d9925c9028a92a1)), closes [#2557](https://github.com/mojaloop/central-ledger/issues/2557)

### [13.14.3](https://github.com/mojaloop/central-ledger/compare/v13.14.2...v13.14.3) (2021-10-01)


### Bug Fixes

* **mojaloop/2525:** transfers are not being assigned to a settlementWindow on transfers version=1.1 ([#866](https://github.com/mojaloop/central-ledger/issues/866)) ([602704b](https://github.com/mojaloop/central-ledger/commit/602704bfb9d63764e66d59d53e42b2469c34bfc3)), closes [#2525](https://github.com/mojaloop/central-ledger/issues/2525)

### [13.14.2](https://github.com/mojaloop/central-ledger/compare/v13.14.1...v13.14.2) (2021-09-29)


### Bug Fixes

* **mojaloop/#2522:** cl-migration scripts should configure quoting tables to utf8 follow-up ([#865](https://github.com/mojaloop/central-ledger/issues/865)) ([dcc57b8](https://github.com/mojaloop/central-ledger/commit/dcc57b8f22bc66fa4e6ae35ce04cf095fce780c6)), closes [mojaloop/#2522](https://github.com/mojaloop/project/issues/2522)

### [13.14.1](https://github.com/mojaloop/central-ledger/compare/v13.14.0...v13.14.1) (2021-09-17)


### Bug Fixes

* change endpoint types to line up with enums ([#863](https://github.com/mojaloop/central-ledger/issues/863)) ([2046288](https://github.com/mojaloop/central-ledger/commit/2046288d7070711a5bb7eb600bf0f1e87c0e8768))

## [13.14.0](https://github.com/mojaloop/central-ledger/compare/v13.13.4...v13.14.0) (2021-09-16)


### Features

* **mojaloop/#2480:** central-ledger migration scripts to configure quote party table utf8 support ([#862](https://github.com/mojaloop/central-ledger/issues/862)) ([bf4da0e](https://github.com/mojaloop/central-ledger/commit/bf4da0e7645edf2e701b36b9f78c32c8783136b8)), closes [mojaloop/#2480](https://github.com/mojaloop/project/issues/2480)

### [13.13.4](https://github.com/mojaloop/central-ledger/compare/v13.13.3...v13.13.4) (2021-08-24)


### Chore

* **deps:** bump path-parse from 1.0.6 to 1.0.7 ([#858](https://github.com/mojaloop/central-ledger/issues/858)) ([77d4251](https://github.com/mojaloop/central-ledger/commit/77d42518075e200a00a958a19db35591d96b6f65))

### [13.13.3](https://github.com/mojaloop/central-ledger/compare/v13.13.1...v13.13.3) (2021-08-06)


### Chore

* **deps:** [security] bump normalize-url from 4.5.0 to 4.5.1 ([#848](https://github.com/mojaloop/central-ledger/issues/848)) ([d3f0c48](https://github.com/mojaloop/central-ledger/commit/d3f0c48f176f73b0e682f3cd14222bdb1546751a))
* **deps:** [security] bump tar from 6.1.0 to 6.1.3 ([#855](https://github.com/mojaloop/central-ledger/issues/855)) ([ec9e5cc](https://github.com/mojaloop/central-ledger/commit/ec9e5cc4c9ee56fa7caa628b9cc6cdfe9723cfe8))
* **deps:** [security] bump urijs from 1.19.6 to 1.19.7 ([#854](https://github.com/mojaloop/central-ledger/issues/854)) ([97db6ac](https://github.com/mojaloop/central-ledger/commit/97db6ac73eefb5628843121d8ad7eec9238bc030))
* **release:** 13.13.2 [skip ci] ([a969db1](https://github.com/mojaloop/central-ledger/commit/a969db1bf3ea212ea1ef06dda31db1bf23134ff6))

### [13.13.2](https://github.com/mojaloop/central-ledger/compare/v13.13.1...v13.13.2) (2021-08-06)


### Chore

* **deps:** [security] bump normalize-url from 4.5.0 to 4.5.1 ([#848](https://github.com/mojaloop/central-ledger/issues/848)) ([d3f0c48](https://github.com/mojaloop/central-ledger/commit/d3f0c48f176f73b0e682f3cd14222bdb1546751a))
* **deps:** [security] bump urijs from 1.19.6 to 1.19.7 ([#854](https://github.com/mojaloop/central-ledger/issues/854)) ([97db6ac](https://github.com/mojaloop/central-ledger/commit/97db6ac73eefb5628843121d8ad7eec9238bc030))

### [13.13.1](https://github.com/mojaloop/central-ledger/compare/v13.13.0...v13.13.1) (2021-08-06)


### Chore

* add seeds for /verifications endpoint ([#857](https://github.com/mojaloop/central-ledger/issues/857)) ([024942b](https://github.com/mojaloop/central-ledger/commit/024942b288001fb3b52ebbbd7463aebe1929f150))

## [13.13.0](https://github.com/mojaloop/central-ledger/compare/v13.12.1...v13.13.0) (2021-06-30)


### Features

* **#2300:** add logging statements for all errors ([#852](https://github.com/mojaloop/central-ledger/issues/852)) ([2cd6446](https://github.com/mojaloop/central-ledger/commit/2cd64460bfa4c9858c32fb221c01d3a4d64ac504)), closes [#2300](https://github.com/mojaloop/central-ledger/issues/2300)

### [13.12.1](https://github.com/mojaloop/central-ledger/compare/v13.11.1...v13.12.1) (2021-06-22)


### Bug Fixes

* helm release 12.1 for default settlement functionality  ([#853](https://github.com/mojaloop/central-ledger/issues/853)) ([7904b76](https://github.com/mojaloop/central-ledger/commit/7904b76f0f56539a4024b9d5233f77423ddcd63b))

### [13.11.1](https://github.com/mojaloop/central-ledger/compare/v13.11.0...v13.11.1) (2021-06-15)


### Chore

* remove seeds added by mistake ([#850](https://github.com/mojaloop/central-ledger/issues/850)) ([b5195ac](https://github.com/mojaloop/central-ledger/commit/b5195ac2806683ec38035aa71a978ba0444b0be9))

## [13.11.0](https://github.com/mojaloop/central-ledger/compare/v13.10.2...v13.11.0) (2021-06-13)


### Features

* add endpoints for last stage of account linking ([#849](https://github.com/mojaloop/central-ledger/issues/849)) ([eff5c7f](https://github.com/mojaloop/central-ledger/commit/eff5c7f3c099c28b631725709e69902fb6773739))


### Chore

* **deps:** [security] bump hosted-git-info from 2.8.8 to 2.8.9 ([#840](https://github.com/mojaloop/central-ledger/issues/840)) ([d093895](https://github.com/mojaloop/central-ledger/commit/d093895b0bca6a4a2d36e86547ccafe39aa3b8f1))

### [13.10.2](https://github.com/mojaloop/central-ledger/compare/v13.10.0...v13.10.2) (2021-05-26)


### Bug Fixes

* helm release v12.1.0 ([#845](https://github.com/mojaloop/central-ledger/issues/845)) ([51731b0](https://github.com/mojaloop/central-ledger/commit/51731b0f1656d87bb1e1fe4ea4425ab2a385cae0))

## [13.10.0](https://github.com/mojaloop/central-ledger/compare/v13.9.0...v13.10.0) (2021-05-14)


### Features

* **2151:** helm-release-v12.1.0 ([#844](https://github.com/mojaloop/central-ledger/issues/844)) ([2b1ecab](https://github.com/mojaloop/central-ledger/commit/2b1ecabbfbbd46807749a6986f1a3d8643d1dba7))

## [13.9.0](https://github.com/mojaloop/central-ledger/compare/v13.8.0...v13.9.0) (2021-05-14)


### Features

* **2151:** helm-release-v12.1.0 ([#843](https://github.com/mojaloop/central-ledger/issues/843)) ([02fa819](https://github.com/mojaloop/central-ledger/commit/02fa819dac16d301f626177871d99e225982098d))

## [13.8.0](https://github.com/mojaloop/central-ledger/compare/v13.6.0...v13.8.0) (2021-05-14)


### Features

* **2151:** helm-release-v12.1.0 ([#842](https://github.com/mojaloop/central-ledger/issues/842)) ([459c9e0](https://github.com/mojaloop/central-ledger/commit/459c9e0890bb4a56e240c22ef2490927087f0204))

## [13.6.0](https://github.com/mojaloop/central-ledger/compare/v13.4.0...v13.6.0) (2021-05-12)


### Features

* **#2123:** default settlement model added ([#839](https://github.com/mojaloop/central-ledger/issues/839)) ([605177a](https://github.com/mojaloop/central-ledger/commit/605177af94314e5170c7d1927b2492dd8060c4b5)), closes [#2123](https://github.com/mojaloop/central-ledger/issues/2123)

## [13.4.0](https://github.com/mojaloop/central-ledger/compare/v13.3.0...v13.4.0) (2021-05-07)


### Features

* add services endpoint seeds ([#838](https://github.com/mojaloop/central-ledger/issues/838)) ([233785e](https://github.com/mojaloop/central-ledger/commit/233785e73662782be29c12590007313bda21b2d5))

## [13.3.0](https://github.com/mojaloop/central-ledger/compare/v13.2.6...v13.3.0) (2021-05-04)


### Features

* **db migrations:** fix subid db ([#836](https://github.com/mojaloop/central-ledger/issues/836)) ([de5077a](https://github.com/mojaloop/central-ledger/commit/de5077a478131455f43ec478e55caa7d2c5ce295))


### Bug Fixes

* **security:** Bump y18n from 3.2.1 to 3.2.2 ([#830](https://github.com/mojaloop/central-ledger/issues/830)) ([32346e5](https://github.com/mojaloop/central-ledger/commit/32346e522075589c956e9f2d7a979b2905215c89))
* package.json & package-lock.json to reduce vulnerabilities ([#829](https://github.com/mojaloop/central-ledger/issues/829)) ([16a75af](https://github.com/mojaloop/central-ledger/commit/16a75af6ff7bc7aa7ed45d11344ec976c0cfd9bc))


### Chore

* **deps:** bump djv from 2.1.2 to 2.1.4 ([#833](https://github.com/mojaloop/central-ledger/issues/833)) ([182a591](https://github.com/mojaloop/central-ledger/commit/182a591196e2056440f4aaf5ca5b9dceccbc81ed))

### [13.2.6](https://github.com/mojaloop/central-ledger/compare/v13.2.5...v13.2.6) (2021-03-15)


### Chore

* add patch consentRequest and put cr error endpoints ([#828](https://github.com/mojaloop/central-ledger/issues/828)) ([6cb311a](https://github.com/mojaloop/central-ledger/commit/6cb311a5526efc12011b96f09d4857f7926fe345))

### [13.2.5](https://github.com/mojaloop/central-ledger/compare/v13.2.4...v13.2.5) (2021-03-05)


### Bug Fixes

* [#1977](https://github.com/mojaloop/central-ledger/issues/1977) timeout enumeration for cron job fixed ([#824](https://github.com/mojaloop/central-ledger/issues/824)) ([2bb426d](https://github.com/mojaloop/central-ledger/commit/2bb426d52b29a9c797b1a2307110acf3c0082b7e))

### [13.2.4](https://github.com/mojaloop/central-ledger/compare/v13.2.3...v13.2.4) (2021-03-05)

### [13.2.3](https://github.com/mojaloop/central-ledger/compare/v13.2.2...v13.2.3) (2021-02-25)


### Chore

* add accounts callback endpoints ([#822](https://github.com/mojaloop/central-ledger/issues/822)) ([9e4d017](https://github.com/mojaloop/central-ledger/commit/9e4d017120dc8030c1cb66ded31b73c9f47aafa5))

### [13.2.2](https://github.com/mojaloop/central-ledger/compare/v13.2.1...v13.2.2) (2021-02-24)


### Chore

* fix hidden commit types not being included in changelog ([#821](https://github.com/mojaloop/central-ledger/issues/821)) ([3a490c1](https://github.com/mojaloop/central-ledger/commit/3a490c18ecba7b481ee65431700a886c9e963673))

### [13.2.1](https://github.com/mojaloop/central-ledger/compare/v13.2.0...v13.2.1) (2021-02-23)


### Bug Fixes

* branch filter regex ([#820](https://github.com/mojaloop/central-ledger/issues/820)) ([14a04be](https://github.com/mojaloop/central-ledger/commit/14a04bedfcbde05b495f36938c6fef666090eef3))

## [13.2.0](https://github.com/mojaloop/central-ledger/compare/v13.1.1...v13.2.0) (2021-02-23)


### Features

* enable feature branch based releases ([#819](https://github.com/mojaloop/central-ledger/issues/819)) ([346f09f](https://github.com/mojaloop/central-ledger/commit/346f09f98613b84a1ba2e21a9f5d869a516b3bde))

### [13.1.1](https://github.com/mojaloop/central-ledger/compare/v13.1.0...v13.1.1) (2021-02-23)
