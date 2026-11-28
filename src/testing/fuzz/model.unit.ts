import { describe, it } from 'node:test'
import MockClock from '../mock-clock'
import PRNG from '../prng'
import { Snapshot } from '../snapshot'
import ReferenceClearing from './model'

describe('reference-clearing imperative tests', () => {
  it(`Net debit cap considers the total amount committed`, () => {
    const dfspIds = ['dfsp_a', 'dfsp_b', 'dfsp_c']
    const model = new ReferenceClearing(dfspIds)
    const prng = new PRNG(10)
    const clock = new MockClock(prng, new Date('2026-01-01'))

    model.deposit('dfsp_a', 50_000n);
    model.deposit('dfsp_b', 50_000n);
    model.deposit('dfsp_c', 50_000n);

    model.setNetDebitCap({ dfspId: 'dfsp_a', amount: ReferenceClearing.MAX_U128 })
    model.setNetDebitCap({ dfspId: 'dfsp_b', amount: 25_000n })
    model.setNetDebitCap({ dfspId: 'dfsp_c', amount: 50_000n })

    model.setClearingCredit({ dfspId: 'dfsp_a', clearingCredit: true })
    model.setClearingCredit({ dfspId: 'dfsp_b', clearingCredit: true })
    model.setClearingCredit({ dfspId: 'dfsp_c', clearingCredit: false })

    const paymentA = model.payPrepare({
      payer: 'dfsp_a', payee: 'dfsp_b', amount: 1000n, ts: clock.now
    })
    model.payFulfil(paymentA)

    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable           10.00            
    liability:Unrestricted                    490.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                        10.00
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      260.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    dfsp_c (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    500.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))

    model.setNetDebitCap({ dfspId: 'dfsp_a', amount: 1100n })
    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable           10.00            
    liability:Unrestricted                      1.00
    liability:Restricted                      489.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                        10.00
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      260.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    dfsp_c (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    500.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))
  })

  it('simple payment', () => {
    const dfspIds = ['dfsp_a', 'dfsp_b']
    const model = new ReferenceClearing(dfspIds)
    const prng = new PRNG(10)
    const clock = new MockClock(prng, new Date('2026-01-01'))

    model.deposit('dfsp_a', 50_000n);
    model.deposit('dfsp_b', 50_000n);

    model.setNetDebitCap({ dfspId: 'dfsp_a', amount: ReferenceClearing.MAX_U128 })
    model.setNetDebitCap({ dfspId: 'dfsp_b', amount: 25_000n })

    model.setClearingCredit({ dfspId: 'dfsp_a', clearingCredit: true })
    model.setClearingCredit({ dfspId: 'dfsp_b', clearingCredit: true })

    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    500.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      250.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))

    const paymentA = model.payPrepare({
      payer: 'dfsp_a', payee: 'dfsp_b', amount: 1000n, ts: clock.now
    })
    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    490.00
    liability:Restricted                            
    liability:Reserved                         10.00
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      250.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))

    model.payFulfil(paymentA)
    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable           10.00            
    liability:Unrestricted                    490.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                        10.00
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      260.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))
    model.sweepPayableAndReturned()

    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable           10.00            
    liability:Unrestricted                    490.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                        10.00
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      260.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))
  })

  it('pay and settle, with clearing credit', () => {
    const dfspIds = ['dfsp_a', 'dfsp_b']
    const model = new ReferenceClearing(dfspIds)
    const prng = new PRNG(10)
    const clock = new MockClock(prng, new Date('2026-01-01'))

    model.deposit('dfsp_a', 50_000n);
    model.deposit('dfsp_b', 50_000n);

    model.setNetDebitCap({ dfspId: 'dfsp_a', amount: ReferenceClearing.MAX_U128 })
    model.setNetDebitCap({ dfspId: 'dfsp_b', amount: 25_000n })

    model.setClearingCredit({ dfspId: 'dfsp_a', clearingCredit: true })
    model.setClearingCredit({ dfspId: 'dfsp_b', clearingCredit: true })

    const paymentA = model.payPrepare({
      payer: 'dfsp_a', payee: 'dfsp_b', amount: 1000n, ts: clock.now
    })
    model.payFulfil(paymentA)
    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable           10.00            
    liability:Unrestricted                    490.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                        10.00
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      260.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))

    model.sweepPayableAndReturned()

    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable           10.00            
    liability:Unrestricted                    490.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                        10.00
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      260.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))

    model.settle({
      windows: [[new Date(0), new Date('2028-01-01')]]
    })

    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             490.00            
        asset:Receivable                            
    liability:Unrestricted                    490.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             510.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      260.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))
  })

  it('pay and settle, no clearing credit', () => {
    const dfspIds = ['dfsp_a', 'dfsp_b']
    const model = new ReferenceClearing(dfspIds)
    const prng = new PRNG(10)
    const clock = new MockClock(prng, new Date('2026-01-01'))

    model.deposit('dfsp_a', 50_000n);
    model.deposit('dfsp_b', 50_000n);

    model.setNetDebitCap({ dfspId: 'dfsp_a', amount: ReferenceClearing.MAX_U128 })
    model.setNetDebitCap({ dfspId: 'dfsp_b', amount: 25_000n })

    model.setClearingCredit({ dfspId: 'dfsp_a', clearingCredit: true })
    model.setClearingCredit({ dfspId: 'dfsp_b', clearingCredit: false })

    const paymentA = model.payPrepare({
      payer: 'dfsp_a', payee: 'dfsp_b', amount: 1000n, ts: clock.now
    })
    model.payFulfil(paymentA)
    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable           10.00            
    liability:Unrestricted                    490.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                        10.00
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      250.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                          10.00
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))

    model.sweepPayableAndReturned()

    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable           10.00            
    liability:Unrestricted                    490.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                        10.00
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      250.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                          10.00
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))

    model.settle({
      windows: [[new Date(0), new Date('2028-01-01')]]
    })

    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             490.00            
        asset:Receivable                            
    liability:Unrestricted                    490.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             510.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      260.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))
  })

  it('pay and settle, 3 parties', () => {
    const dfspIds = ['dfsp_a', 'dfsp_b', 'dfsp_c']
    const model = new ReferenceClearing(dfspIds)
    const prng = new PRNG(10)
    const clock = new MockClock(prng, new Date('2026-01-01'))

    model.deposit('dfsp_a', 50_000n);
    model.deposit('dfsp_b', 50_000n);
    model.deposit('dfsp_c', 50_000n);

    model.setNetDebitCap({ dfspId: 'dfsp_a', amount: ReferenceClearing.MAX_U128 })
    model.setNetDebitCap({ dfspId: 'dfsp_b', amount: 25_000n })
    model.setNetDebitCap({ dfspId: 'dfsp_c', amount: 25_000n })

    model.setClearingCredit({ dfspId: 'dfsp_a', clearingCredit: true })
    model.setClearingCredit({ dfspId: 'dfsp_b', clearingCredit: true })
    model.setClearingCredit({ dfspId: 'dfsp_c', clearingCredit: false })

    const paymentA = model.payPrepare({
      payer: 'dfsp_a', payee: 'dfsp_b', amount: 1000n, ts: clock.now
    })
    model.payFulfil(paymentA)
    model.sweepPayableAndReturned()

    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable           10.00            
    liability:Unrestricted                    490.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                        10.00
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      260.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    dfsp_c (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      250.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))

    const paymentB = model.payPrepare({
      payer: 'dfsp_b', payee: 'dfsp_c', amount: 400n, ts: clock.now
    })
    model.payFulfil(paymentB)
    model.sweepPayableAndReturned()

    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable           10.00            
    liability:Unrestricted                    490.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                        10.00
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable            4.00            
    liability:Unrestricted                    246.00
    liability:Restricted                      260.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                         4.00
    liability:Payable                               
    
    dfsp_c (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      250.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                           4.00
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))

    model.settle({
      windows: [[new Date(0), new Date('2028-01-01')]]
    })

    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             490.00            
        asset:Receivable                            
    liability:Unrestricted                    490.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             506.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      256.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    dfsp_c (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             504.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      254.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))
  })

  it('pay and settle, toggle clearing credit', () => {
    const dfspIds = ['dfsp_a', 'dfsp_b']
    const model = new ReferenceClearing(dfspIds)
    const prng = new PRNG(10)
    const clock = new MockClock(prng, new Date('2026-01-01'))

    model.deposit('dfsp_a', 50_000n);
    model.deposit('dfsp_b', 50_000n);

    model.setNetDebitCap({ dfspId: 'dfsp_a', amount: ReferenceClearing.MAX_U128 })
    model.setNetDebitCap({ dfspId: 'dfsp_b', amount: 25_000n })

    model.setClearingCredit({ dfspId: 'dfsp_a', clearingCredit: true })
    model.setClearingCredit({ dfspId: 'dfsp_b', clearingCredit: true })

    const paymentA = model.payPrepare({
      payer: 'dfsp_a', payee: 'dfsp_b', amount: 1000n, ts: clock.now
    })
    model.payFulfil(paymentA)
    model.sweepPayableAndReturned()

    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable           10.00            
    liability:Unrestricted                    490.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                        10.00
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      260.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))

    model.setClearingCredit({ dfspId: 'dfsp_b', clearingCredit: false })

    const paymentB = model.payPrepare({
      payer: 'dfsp_a', payee: 'dfsp_b', amount: 1500n, ts: clock.now
    })
    model.payFulfil(paymentB)
    model.sweepPayableAndReturned()

    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable           25.00            
    liability:Unrestricted                    475.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                        25.00
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      260.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                          15.00
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))

    const paymentC = model.payPrepare({
      payer: 'dfsp_b', payee: 'dfsp_a', amount: 2700n, ts: new Date("2027-01-02")
    })
    model.payFulfil(paymentC)

    model.settle({
      windows: [[new Date(0), new Date('2027-01-01')]]
    })

    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             475.00            
        asset:Receivable                            
    liability:Unrestricted                    502.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             525.00            
        asset:Receivable           27.00            
    liability:Unrestricted                    223.00
    liability:Restricted                      275.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                        27.00
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))
  })

  it('settlement liquidity', () => {
    const dfspIds = ['dfsp_a', 'dfsp_b']
    const model = new ReferenceClearing(dfspIds)
    const prng = new PRNG(10)
    const clock = new MockClock(prng, new Date('2026-01-01'))

    model.deposit('dfsp_a', 1000n);
    model.deposit('dfsp_b', 1000n);

    model.setNetDebitCap({ dfspId: 'dfsp_a', amount: ReferenceClearing.MAX_U128 })
    model.setNetDebitCap({ dfspId: 'dfsp_b', amount: ReferenceClearing.MAX_U128 })

    model.setClearingCredit({ dfspId: 'dfsp_a', clearingCredit: true })
    model.setClearingCredit({ dfspId: 'dfsp_b', clearingCredit: true })

    model.payPrepareAndFulfil({
      payer: 'dfsp_a', payee: 'dfsp_b', amount: 900n, ts: new Date('2026-01-01')
    })
    model.sweepPayableAndReturned()

    model.settle({
      windows: [[new Date(0), new Date('2026-01-02')]]
    })

    model.payPrepareAndFulfil({
      payer: 'dfsp_b', payee: 'dfsp_a', amount: 500n, ts: new Date('2026-01-03')
    })
    model.sweepPayableAndReturned()

    // dfsp_a uses clearing credit to send back to dfsp_b.
    model.payPrepareAndFulfil({
      payer: 'dfsp_a', payee: 'dfsp_b', amount: 600n, ts: new Date('2026-01-04')
    })
    model.sweepPayableAndReturned()
    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit               1.00            
        asset:Receivable            6.00            
    liability:Unrestricted                          
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                         6.00
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit              19.00            
        asset:Receivable            5.00            
    liability:Unrestricted                     20.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                         5.00
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))

    model.settle({
      windows: [[new Date('2026-01-02'), new Date('2026-01-05')]]
    })
    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit                               
        asset:Receivable                            
    liability:Unrestricted                          
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit              20.00            
        asset:Receivable                            
    liability:Unrestricted                     20.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))
  })

  it('Out of order settlement can cause deposit to overdraw.', () => {
    const dfspIds = ['dfsp_a', 'dfsp_b']
    const model = new ReferenceClearing(dfspIds)
    const prng = new PRNG(10)
    const clock = new MockClock(prng, new Date('2026-01-01'))

    model.deposit('dfsp_a', 50_000n)
    model.deposit('dfsp_b', 50_000n)

    model.setNetDebitCap({ dfspId: 'dfsp_a', amount: ReferenceClearing.MAX_U128 })
    model.setNetDebitCap({ dfspId: 'dfsp_b', amount: 25_000n })

    model.setClearingCredit({ dfspId: 'dfsp_a', clearingCredit: true })
    model.setClearingCredit({ dfspId: 'dfsp_b', clearingCredit: true })

    model.payPrepareAndFulfil({
      payer: 'dfsp_a', payee: 'dfsp_b', amount: 1000n, ts: new Date('2026-01-01')
    })
    model.payPrepareAndFulfil({
      payer: 'dfsp_a', payee: 'dfsp_b', amount: 49_000n, ts: new Date('2026-01-02')
    })
    model.payPrepareAndFulfil({
      payer: 'dfsp_b', payee: 'dfsp_a', amount: 25_000n, ts: new Date('2026-01-04')
    })
    model.sweepPayableAndReturned()
    model.payPrepareAndFulfil({
      payer: 'dfsp_a', payee: 'dfsp_b', amount: 1_000n, ts: new Date('2026-01-05')
    })
    model.sweepPayableAndReturned()

    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable          510.00            
    liability:Unrestricted                    240.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                       510.00
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable          250.00            
    liability:Unrestricted                          
    liability:Restricted                      760.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                       250.00
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))

    // Settle first 2 payments to clear out dfsp_a's deposit.
    model.settle({
      windows: [[new Date('2026-01-01'), new Date('2026-01-03')]]
    })
    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit                               
        asset:Receivable           10.00            
    liability:Unrestricted                    240.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                        10.00
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit           1,000.00            
        asset:Receivable          250.00            
    liability:Unrestricted                          
    liability:Restricted                      760.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                       250.00
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))


    // Settle last payment, which was only backed by clearing credit.
    // This causes `dfsp_a:asset:Deposit` to go into overdraft.
    model.settle({
      windows: [[new Date('2026-01-05'), new Date('2026-01-06')]]
    })

    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit                          10.00
        asset:Receivable                            
    liability:Unrestricted                    240.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit           1,010.00            
        asset:Receivable          250.00            
    liability:Unrestricted                          
    liability:Restricted                      760.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                       250.00
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))

    model.settle({
      windows: [[new Date('2026-01-04'), new Date('2026-01-05')]]
    })

    Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             240.00            
        asset:Receivable                            
    liability:Unrestricted                    240.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             760.00            
        asset:Receivable                            
    liability:Unrestricted                    250.00
    liability:Restricted                      510.00
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(clock.now))
  })

  it(
    'Cannot withdraw over the deposit amount',
    { expectFailure: /Credits must not exceed debits./ },
    () => {
      const dfspIds = ['dfsp_a', 'dfsp_b']
      const model = new ReferenceClearing(dfspIds)

      model.deposit('dfsp_a', 50_000n)
      model.deposit('dfsp_b', 50_000n)
      model.setClearingCredit({ dfspId: 'dfsp_a', clearingCredit: true })

      model.payPrepareAndFulfil({
        payer: 'dfsp_b', payee: 'dfsp_a', amount: 2_000n, ts: new Date('2026-01-01')
      }
      )
      model.sweepPayableAndReturned()

      Snapshot.from(`---
    dfsp_a (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable                            
    liability:Unrestricted                    520.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                             
    liability:Payable                               
    
    dfsp_b (USD)                      DR          CR
    ────────────────────────────────────────────────
        asset:Deposit             500.00            
        asset:Receivable           20.00            
    liability:Unrestricted                    480.00
    liability:Restricted                            
    liability:Reserved                              
    liability:Returned                              
    liability:Committed                        20.00
    liability:Payable                               
    
    scheme (USD)                      DR          CR
    ────────────────────────────────────────────────
    liability:Settlement                            
    `).checkStringUnwrap(model.tAccounts(new Date()))

      model.withdrawPrepare('dfsp_a', 51_000n)
    })
})