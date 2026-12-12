import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, IsNull, type EntityManager } from 'typeorm';
import { TripStatus } from '../database/enums.js';
import { ItineraryItemComment } from './itinerary-item-comment.entity.js';
import { ItineraryItemVote } from './itinerary-item-vote.entity.js';
import { ItineraryItem } from './itinerary-item.entity.js';
import { lockedTrip, memberFor, readPayload } from './trip-access.js';
import type { TripMember } from './trip-member.entity.js';

function thisComment(
  comment: ItineraryItemComment,
  displayName: string,
  editable: boolean,
) {
  const { id, body, createdAt } = comment;
  return { id, body, displayName, createdAt, editable };
}

function commentBody(body: unknown): string {
  const value = readPayload(body, ['body']).body;
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    Array.from(value.trim()).length > 1000
  ) {
    throw new BadRequestException('Nhập bình luận từ 1 đến 1000 ký tự.');
  }
  return value.trim();
}

async function requireItem(
  manager: EntityManager,
  tripId: string,
  itemId: string,
) {
  if (!(await manager.existsBy(ItineraryItem, { id: itemId, tripId })))
    throw new NotFoundException('Không tìm thấy mục lịch trình.');
}

@Injectable()
export class ItineraryFeedbackService {
  constructor(private readonly database: DataSource) {}

  async read(tripId: string, itemId: string, userId: string) {
    const manager = this.database.manager;
    const member = await memberFor(manager, tripId, userId);
    const item = await manager.findOne(ItineraryItem, {
      where: { id: itemId, tripId },
      relations: { trip: true },
    });
    if (!item) throw new NotFoundException('Không tìm thấy mục lịch trình.');
    const [votes, comments] = await Promise.all([
      // Phiếu của người đã rời chuyến không còn được đếm.
      manager.find(ItineraryItemVote, {
        where: { itemId, member: { removedAt: IsNull() } },
        relations: { member: true },
      }),
      manager.find(ItineraryItemComment, {
        where: { itemId },
        relations: { member: true },
        order: { createdAt: 'ASC', id: 'ASC' },
      }),
    ]);
    return {
      yes: votes.filter(({ value }) => value === 1).length,
      no: votes.filter(({ value }) => value === -1).length,
      myVote:
        votes.find(({ memberId }) => memberId === member.id)?.value ?? null,
      comments: comments.map((comment) =>
        thisComment(
          comment,
          comment.member.displayName,
          comment.memberId === member.id &&
            item.trip.status === TripStatus.Planning,
        ),
      ),
    };
  }

  async vote(tripId: string, itemId: string, userId: string, body: unknown) {
    const { value } = readPayload(body, ['value']);
    if (value !== 1 && value !== -1 && value !== null)
      throw new BadRequestException('Giá trị bình chọn không hợp lệ.');
    await this.write(tripId, itemId, userId, async (manager, member) => {
      const key = { itemId, memberId: member.id };
      if (value === null) await manager.delete(ItineraryItemVote, key);
      else
        await manager.upsert(ItineraryItemVote, { ...key, value }, [
          'itemId',
          'memberId',
        ]);
    });
  }

  async createComment(
    tripId: string,
    itemId: string,
    userId: string,
    body: unknown,
  ) {
    const value = commentBody(body);
    return this.write(tripId, itemId, userId, async (manager, member) => {
      const comment = await manager.save(
        manager.create(ItineraryItemComment, {
          itemId,
          memberId: member.id,
          body: value,
        }),
      );
      return thisComment(comment, member.displayName, true);
    });
  }

  async editComment(
    tripId: string,
    itemId: string,
    commentId: string,
    userId: string,
    body: unknown,
  ) {
    const value = commentBody(body);
    return this.write(tripId, itemId, userId, async (manager, member) => {
      const comment = await this.ownComment(
        manager,
        itemId,
        commentId,
        member.id,
      );
      await manager.update(
        ItineraryItemComment,
        { id: comment.id, itemId, memberId: member.id },
        { body: value },
      );
      comment.body = value;
      return thisComment(comment, member.displayName, true);
    });
  }

  async deleteComment(
    tripId: string,
    itemId: string,
    commentId: string,
    userId: string,
  ) {
    await this.write(tripId, itemId, userId, async (manager, member) => {
      const comment = await this.ownComment(
        manager,
        itemId,
        commentId,
        member.id,
      );
      await manager.softDelete(ItineraryItemComment, {
        id: comment.id,
        itemId,
        memberId: member.id,
      });
    });
  }

  private async ownComment(
    manager: EntityManager,
    itemId: string,
    id: string,
    memberId: string,
  ) {
    const comment = await manager.findOneBy(ItineraryItemComment, {
      id,
      itemId,
    });
    if (!comment) throw new NotFoundException('Không tìm thấy bình luận.');
    if (comment.memberId !== memberId)
      throw new ForbiddenException('Chỉ tác giả được thay đổi bình luận.');
    return comment;
  }

  private write<T>(
    tripId: string,
    itemId: string,
    userId: string,
    operation: (manager: EntityManager, member: TripMember) => Promise<T>,
  ) {
    return this.database.transaction(async (manager) => {
      const member = await memberFor(manager, tripId, userId);
      const trip = await lockedTrip(manager, tripId);
      await requireItem(manager, tripId, itemId);
      if (trip.status !== TripStatus.Planning)
        throw new ForbiddenException('Chuyến đi này chỉ cho phép xem góp ý.');
      return operation(manager, member);
    });
  }
}
