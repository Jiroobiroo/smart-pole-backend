// ─────────────────────────────────────────────────────────────────────────────
// Application Use Case: GetCommands + GetCommand
// ─────────────────────────────────────────────────────────────────────────────

import { ICommandRepository, Command, NotFoundError } from '../../domain';

export class GetCommandsUseCase {
  constructor(private readonly commandRepo: ICommandRepository) {}

  async execute(poleId: string, limit = 50): Promise<Command[]> {
    return this.commandRepo.findByPoleId(poleId, limit);
  }
}

export class GetCommandUseCase {
  constructor(private readonly commandRepo: ICommandRepository) {}

  async execute(commandId: string): Promise<Command> {
    const command = await this.commandRepo.findById(commandId);
    if (!command) throw new NotFoundError('Command', commandId);
    return command;
  }
}
