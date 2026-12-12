# Changelog

## [0.5.0](https://github.com/hajisan/harvest-administration/compare/v0.4.0...v0.5.0) (2026-12-12)


### Features

* create the week's harvest plan from last week (US-HL-01) ([#115](https://github.com/hajisan/harvest-administration/issues/115)) ([1f68ed6](https://github.com/hajisan/harvest-administration/commit/1f68ed677dde6a67b5251793f644e02269d20892))
* define seasons in ISO weeks (US-MD-04) ([#101](https://github.com/hajisan/harvest-administration/issues/101)) ([a81b0a0](https://github.com/hajisan/harvest-administration/commit/a81b0a0738dbfc37235b54eb6bea8732b23c8b24))
* first administrator chooses their own password at the first login ([#80](https://github.com/hajisan/harvest-administration/issues/80)) ([b79afd3](https://github.com/hajisan/harvest-administration/commit/b79afd38ac01390d625d55a19df185b0ba64cfd1))
* manage containers with tare and icon (US-MD-03) ([#96](https://github.com/hajisan/harvest-administration/issues/96)) ([c25a331](https://github.com/hajisan/harvest-administration/commit/c25a33101775b65c509267a87bd80146e55ac645))
* manage crops with category and plant family (US-MD-01) ([#97](https://github.com/hajisan/harvest-administration/issues/97)) ([e4e2b08](https://github.com/hajisan/harvest-administration/commit/e4e2b0855f06ff166280d412e24b02c570f3b1bc))
* manage customers and link kitchen users to a customer (US-MD-02) ([#100](https://github.com/hajisan/harvest-administration/issues/100)) ([813716a](https://github.com/hajisan/harvest-administration/commit/813716a332fa70e9df7af7b31f0ee25f07a5329d))
* set a price per kg with a validity period (US-PR-01) ([#108](https://github.com/hajisan/harvest-administration/issues/108)) ([24e77f6](https://github.com/hajisan/harvest-administration/commit/24e77f6850073c7d808958182ba148461da847ba))
* set status, quantity and note per crop on the harvest plan (US-HL-02) ([#118](https://github.com/hajisan/harvest-administration/issues/118)) ([ab11780](https://github.com/hajisan/harvest-administration/commit/ab117808b9c185060cf73119d76c3ee03d174940))
* store and show the organic certification number (US-MD-05) ([#102](https://github.com/hajisan/harvest-administration/issues/102)) ([06182eb](https://github.com/hajisan/harvest-administration/commit/06182ebdb296c2679654e7d743c10f3ddbbd0ae4))


### Bug fixes

* operator can recover the only administrator's password ([#90](https://github.com/hajisan/harvest-administration/issues/90)) ([cc82623](https://github.com/hajisan/harvest-administration/commit/cc826237c2b531179588db6a5e1d7b9951d8fcbf))
* **web:** only the matching role can open each start page ([#86](https://github.com/hajisan/harvest-administration/issues/86)) ([575a47b](https://github.com/hajisan/harvest-administration/commit/575a47b12abe0849f2a1041c3d9a912a2ddac760))
* **web:** only users without roles can open the no-access page ([#89](https://github.com/hajisan/harvest-administration/issues/89)) ([35f44b2](https://github.com/hajisan/harvest-administration/commit/35f44b2730c53d180562c1bec8e3bb67ef4ef36e))


### Documentation

* add role and organisation criteria to stories and add US-AU-05 and US-AU-06 ([#79](https://github.com/hajisan/harvest-administration/issues/79)) ([36a047a](https://github.com/hajisan/harvest-administration/commit/36a047a3015973828bded44e9cc687c908c5d719))
* align stories with design rounds 3 and 4 ([#107](https://github.com/hajisan/harvest-administration/issues/107)) ([e89a26a](https://github.com/hajisan/harvest-administration/commit/e89a26afeb871b1f6254a0969fac82b99e5ebb0e))
* align stories with the head gardener's answers ([#111](https://github.com/hajisan/harvest-administration/issues/111)) ([74f6eb3](https://github.com/hajisan/harvest-administration/commit/74f6eb36eb0eaa39db472cccefce7573b082fd71))
* align user stories with the design prototype ([#95](https://github.com/hajisan/harvest-administration/issues/95)) ([2a61b13](https://github.com/hajisan/harvest-administration/commit/2a61b13bca6f2531d85c1403bf9caeef31912115))
* release only when deploying to stage ([#82](https://github.com/hajisan/harvest-administration/issues/82)) ([c4b2572](https://github.com/hajisan/harvest-administration/commit/c4b257273bf2edb87d84c622533dca5176792997))

## [0.4.0](https://github.com/hajisan/harvest-administration/compare/v0.3.0...v0.4.0) (2026-12-08)


### Features

* admin resets a password and users choose their own after a temporary one ([#73](https://github.com/hajisan/harvest-administration/issues/73)) ([e16450e](https://github.com/hajisan/harvest-administration/commit/e16450e1a628c09abce545e5bb194de8794f7afb))

## [0.3.0](https://github.com/hajisan/harvest-administration/compare/v0.2.0...v0.3.0) (2026-12-07)


### Features

* admin creates users, assigns roles and deactivates users ([#71](https://github.com/hajisan/harvest-administration/issues/71)) ([db1204c](https://github.com/hajisan/harvest-administration/commit/db1204c4d00becb5f65d4a2a2700bc0ddb89f461))

## [0.2.0](https://github.com/hajisan/harvest-administration/compare/v0.1.0...v0.2.0) (2026-12-07)


### Features

* log in and log out ([#64](https://github.com/hajisan/harvest-administration/issues/64)) ([b05468d](https://github.com/hajisan/harvest-administration/commit/b05468d52b1070170e966075ea8e3274f65546c1))


### Bug fixes

* **api:** install unzip so the Maven wrapper checksum matches in Docker ([#66](https://github.com/hajisan/harvest-administration/issues/66)) ([fce6d39](https://github.com/hajisan/harvest-administration/commit/fce6d399e737567c8534041be357e94de62fc578))

## 0.1.0 (2026-12-06)


### Features

* **api:** scaffold Spring Boot API with Flyway, security and health test ([1878d72](https://github.com/hajisan/harvest-administration/commit/1878d728e8c16790374ecf5b9118b620e98ff707))
* scaffold monorepo with API, web app and Docker Compose ([b608bd6](https://github.com/hajisan/harvest-administration/commit/b608bd64c2ab04fa419c33fc5cd3f2b262cad260))
* **web:** scaffold React PWA with ESLint, Prettier and Vitest ([de8465d](https://github.com/hajisan/harvest-administration/commit/de8465d7b3e4957ff2f93bcd6bd8b256620ab05f))


### Documentation

* add ADRs, data model and user stories ([9df556b](https://github.com/hajisan/harvest-administration/commit/9df556be03d123ed9ce0f868de6bd3783a4d0d9d))
* add ADRs, data model, user stories and .gitignore ([4a8925c](https://github.com/hajisan/harvest-administration/commit/4a8925c2db35d4669a1c5d00d5c09738eac78008))
* add build, test and run commands ([7d05081](https://github.com/hajisan/harvest-administration/commit/7d05081e3a818a4be2effe398612625b6727910c))
