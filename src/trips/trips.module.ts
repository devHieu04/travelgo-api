import { ExperienceController } from '../collaboration/experience.controller.js';
import { CollaborationController } from '../collaboration/collaboration.controller.js';
import { FundController } from '../funds/fund.controller.js';
import { SepayController } from '../expenses/sepay.controller.js';
import { Module } from '@nestjs/common';
import { ExpensesController } from '../expenses/expenses.controller.js';
import { ExpensesService } from '../expenses/expenses.service.js';
import { SettlementsService } from '../expenses/settlements.service.js';
import { HolidayAdvisoriesController } from './holiday-advisories.controller.js';
import { ItineraryFeedbackController } from './itinerary-feedback.controller.js';
import { ItineraryFeedbackService } from './itinerary-feedback.service.js';
import { ItinerarySourcesController } from './itinerary-sources.controller.js';
import { InviteLinkController } from './invite-link.controller.js';
import { ItinerarySourcesService } from './itinerary-sources.service.js';
import { TripItemsController } from './trip-items.controller.js';
import { TripItemsService } from './trip-items.service.js';
import { TripsController } from './trips.controller.js';
import { TripMembersService } from './trip-members.service.js';
import { TripsService } from './trips.service.js';

/** Chuyến đi, thành viên, lời mời, lịch trình, góp ý, hành lý và sổ chi. */
@Module({
  controllers: [
    ExperienceController,
    CollaborationController,
    FundController,
    TripsController,
    TripItemsController,
    ItinerarySourcesController,
    ItineraryFeedbackController,
    HolidayAdvisoriesController,
    ExpensesController,
    SepayController,
    InviteLinkController,
  ],
  providers: [
    TripsService,
    TripMembersService,
    TripItemsService,
    ExpensesService,
    SettlementsService,
    ItinerarySourcesService,
    ItineraryFeedbackService,
  ],
})
export class TripsModule {}
