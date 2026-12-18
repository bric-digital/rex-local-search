// @ts-nocheck

import { test, expect } from './fixtures.js';

test.describe('REX Local Search', () => {
  test('Service worker test: Set identifier', async ({serviceWorker}) => {
    return new Promise<void>((resolve) => {
      setTimeout(() => {
        return new Promise<any>((testResolve) => {
          serviceWorker.evaluate(async () => {
            return new Promise<any>((testResolve) => {
              self.rexCorePlugin.handleMessage({
                'messageType': 'setIdentifier',
                'identifier': 'i-am-rex'
              }, this, (responses:any) => {
                testResolve(responses[0]?.outcome)
              })
            })
          })
          .then((workerResponse) => {
            expect(workerResponse).toEqual('success')

            resolve()
          })
        })
      }, 2500)
    })
  })
})