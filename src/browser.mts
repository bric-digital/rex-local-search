import {
  REXMessageResponse,
  REXWaitForConfigurationMessage,
  REXWaitForConfigurationMessageResponse
} from '@bric/rex-core/types'
import { REXClientModule, registerREXModule } from '@bric/rex-core/browser'

import { REXLocalSearchConfiguration, REXLocalSearchSiteConfiguration, LocalSearchSite } from './types.mjs'
import { GoogleLocalSite } from './sites/google.mjs'

class LocalSearchModule extends REXClientModule {
  configuration?:REXLocalSearchConfiguration
  debug:boolean = false

  sites:LocalSearchSite[] = []

  constructor() {
    super()

    this.sites.push(new GoogleLocalSite())
  }

  toString():string {
    return 'LocalSearchModule'
  }

  setup() {
    for (const site of this.sites) {
      site.preparePage()
    }

    const waitMessage:REXWaitForConfigurationMessage = {
      messageType: 'waitForConfiguration',
      timeoutMs: 10000
    }

    chrome.runtime.sendMessage(waitMessage).then((responses:REXMessageResponse[]) => {
      const response = responses.find((entry) => entry.messageType === 'waitForConfiguration')

      if (response === undefined || response.outcome !== 'success') {
        return
      }

      const configuration = (response as REXWaitForConfigurationMessageResponse).configuration

      this.configuration = ((configuration as any)['local_search'] as REXLocalSearchConfiguration) // eslint-disable-line @typescript-eslint/no-explicit-any

      if (this.debug) {
        console.log(`[rex-local-search] Got config...`)
        console.log(this.configuration)
      }

      if (this.configuration !== undefined && this.configuration.enabled === true) {
        const defaultConfig = this.configuration.sites['default']

        for (const site of this.sites) {
          const config:REXLocalSearchSiteConfiguration = {
            id: 'default'
          }
 
          if (defaultConfig !== undefined) {
            Object.assign(config, defaultConfig)
          }

          const siteConfig = this.configuration.sites[site.identifier()]

          if (siteConfig !== undefined) {
            Object.assign(config, siteConfig)
          }

          site.detectElements(config)
       }
      }
    })


    // new MutationObserver((mutationList, observer) => { // eslint-disable-line @typescript-eslint/no-unused-vars
    //   // console.log(`[rex-local-search] Mutation: ${observer}`)
    //   // console.log(mutationList)
      
    //   if (this.refreshTimeout == 0) {
    //     this.refreshTimeout = window.setTimeout(() => {
    //       this.applyConfiguration()

    //       this.refreshTimeout = 0
    //     }, 250)
    //   }
    // }).observe(document, {subtree: true, childList: true})
  }
}

const plugin = new LocalSearchModule()

registerREXModule(plugin)

export default plugin
