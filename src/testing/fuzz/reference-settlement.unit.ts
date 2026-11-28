import { loggerFactory } from "@mojaloop/central-services-logger/src/contextLogger"
import { describe, it } from "node:test"
import MockClock from "../mock-clock"
import PRNG from "../prng"
import { Snapshot } from "../snapshot"
import ReferenceSettlement from "./reference-settlement"

describe('reference-settlement', () => {
  it('simple case', () => {
    const dfspIds = ['dfsp_a', 'dfsp_b']
    const model = new ReferenceSettlement(dfspIds)
    const prng = new PRNG(42)
    const clock = new MockClock(prng, new Date('2026-01-01'))

    model.deposit('dfsp_a', 10_000n)
    model.deposit('dfsp_b', 10_000n)

    let balanceSheet = model.balanceSheet(clock.now)
    Snapshot.from(`dfsp_a (USD)                      DR          CR
      ────────────────────────────────────────────────
          asset:Deposit             100.00            
      liability:Unrestricted                    100.00
      liability:Restricted                            
      liability:Reserved                              
      
      dfsp_b (USD)                      DR          CR
      ────────────────────────────────────────────────
          asset:Deposit             100.00            
      liability:Unrestricted                    100.00
      liability:Restricted                            
      liability:Reserved                              
      
      `
    ).checkStringUnwrap(balanceSheet.toTAccounts(dfspIds, ['USD']))

    model.pay({
      payer: 'dfsp_a', payee: 'dfsp_b', amount: 100n, ts: clock.now
    })

    clock.tick()
    model.settle({ windows: [[new Date(0), clock.now]] })

    balanceSheet = model.balanceSheet(clock.now)
    Snapshot.from(`dfsp_a (USD)                      DR          CR
      ────────────────────────────────────────────────
          asset:Deposit             100.00            
      liability:Unrestricted                    100.00
      liability:Restricted                            
      liability:Reserved                              
      
      dfsp_b (USD)                      DR          CR
      ────────────────────────────────────────────────
          asset:Deposit             100.00            
      liability:Unrestricted                    100.00
      liability:Restricted                            
      liability:Reserved                              
      
      `
    ).checkStringUnwrap(balanceSheet.toTAccounts(dfspIds, ['USD']))
  })
})
