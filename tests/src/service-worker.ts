// @ts-nocheck

// Implements the necessary functionality to load the REX modules into the 
// extension background service worker context.

import rexCorePlugin, { REXServiceWorkerModule, registerREXModule } from '@bric/rex-core/service-worker'
import rexLocalSearchPlugin from '@bric/rex-local-search/service-worker'
import { assignVariant, fractionFromHash, pickWeighted, validVariants } from '../../src/variant-assignment.mts'
import { renderTemplate, runsText } from '../../src/templates.mts'

console.log(`Imported ${rexCorePlugin} into service worker context...`)
console.log(`Imported ${rexLocalSearchPlugin} into service worker context...`)

self['rexCorePlugin'] = rexCorePlugin
self['rexLocalSearchPlugin'] = rexLocalSearchPlugin
self['assignVariant'] = assignVariant
self['fractionFromHash'] = fractionFromHash
self['pickWeighted'] = pickWeighted
self['validVariants'] = validVariants
self['renderTemplate'] = renderTemplate
self['runsText'] = runsText
self['valueOfFromObject'] = (values) => {
  const calls = []

  return {
    calls,
    valueOf: (name, argument) => {
      calls.push([name, argument])

      return values[name] ?? []
    },
  }
}

self['loggedEvents'] = []

class TestRecordCollectorModule extends REXServiceWorkerModule {
  moduleName() {
    return 'TestRecordCollectorModule'
  }

  setup() {}

  handleMessage(message:any, sender:any, sendResponse:(response:any) => void):boolean {
    if (message.messageType === 'persistEvent') {
      self['loggedEvents'].push({
        name: message.name,
        source: message.source,
        when: message.when,
        ...message.payload,
      })

      sendResponse({
        messageType: message.messageType,
        handler: 'test-record-collector',
        outcome: 'success',
      })

      return true
    }

    return false
  }
}

registerREXModule(new TestRecordCollectorModule())

rexCorePlugin.setup()
