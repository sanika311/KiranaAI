import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { AssistantController } from './assistant.controller.js';
import { AssistantDataService } from './assistant-data.service.js';
import { GoogleGeminiGateway } from './assistant-gemini.gateway.js';
import { AssistantLocalOnlyGuard } from './assistant-local-only.guard.js';
import { AssistantService } from './assistant.service.js';
import { ASSISTANT_GEMINI_GATEWAY } from './assistant.types.js';

@Module({
  imports: [InventoryModule, ReportsModule],
  controllers: [AssistantController],
  providers: [
    AssistantDataService,
    GoogleGeminiGateway,
    AssistantLocalOnlyGuard,
    AssistantService,
    {
      provide: ASSISTANT_GEMINI_GATEWAY,
      useExisting: GoogleGeminiGateway,
    },
  ],
})
export class AssistantModule {}
