// ─────────────────────────────────────────────────────────────────────────────
// Application Use Case: GetPoles / GetPole
// ─────────────────────────────────────────────────────────────────────────────

import { IPoleRepository, Pole, NotFoundError } from '../../domain';

export class GetPolesUseCase {
  constructor(private readonly poleRepo: IPoleRepository) {}

  async execute(): Promise<Pole[]> {
    return this.poleRepo.findAll();
  }
}

export class GetPoleUseCase {
  constructor(private readonly poleRepo: IPoleRepository) {}

  async execute(poleId: string): Promise<Pole> {
    const pole = await this.poleRepo.findById(poleId);
    if (!pole) throw new NotFoundError('Pole', poleId);
    return pole;
  }
}
