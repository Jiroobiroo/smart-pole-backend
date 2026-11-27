// ─────────────────────────────────────────────────────────────────────────────
// Application Use Case: GetReadings
// ─────────────────────────────────────────────────────────────────────────────

import { IReadingRepository, IPoleRepository, Reading, ReadingQuery, NotFoundError } from '../../domain';

export interface GetReadingsInput {
  poleId: string;
  from?: Date;
  to?: Date;
  limit?: number;
  bucketSeconds?: number;
}

export class GetReadingsUseCase {
  constructor(
    private readonly poleRepo: IPoleRepository,
    private readonly readingRepo: IReadingRepository,
  ) {}

  async execute(input: GetReadingsInput): Promise<Reading[]> {
    const pole = await this.poleRepo.findById(input.poleId);
    if (!pole) throw new NotFoundError('Pole', input.poleId);

    const query: ReadingQuery = {
      poleId: input.poleId,
      from: input.from,
      to: input.to,
      limit: input.limit ?? 500,
      bucketSeconds: input.bucketSeconds,
    };

    return this.readingRepo.query(query);
  }
}
