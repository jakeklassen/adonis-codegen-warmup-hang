import { BaseCommand } from '@adonisjs/core/ace'
import type { CommandOptions } from '@adonisjs/core/types/ace'

/**
 * A ready-mode command: boots the app all the way to `ready` and returns.
 * The control case against `codegen`, which only warms up.
 */
export default class Noop extends BaseCommand {
  static commandName = 'demo:noop'
  static description = 'Boot to ready and exit'

  static options: CommandOptions = { startApp: true }

  async run() {
    this.logger.info('noop ran')
  }
}
