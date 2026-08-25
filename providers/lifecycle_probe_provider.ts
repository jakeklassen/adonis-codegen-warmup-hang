import type { ApplicationService } from '@adonisjs/core/types'

/**
 * Logs which lifecycle hooks actually run, so the difference between the
 * warmup-mode `codegen` command and a ready-mode command is observable.
 */
export default class LifecycleProbeProvider {
  constructor(protected app: ApplicationService) {}

  async start() {
    console.log(`[probe] start   (mode=${this.app.getMode?.() ?? 'n/a'})`)
  }

  async ready() {
    console.log('[probe] ready')
  }

  async shutdown() {
    console.log('[probe] shutdown')
  }
}
