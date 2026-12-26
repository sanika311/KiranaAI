import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { AssistantChatDto } from './dto/assistant-chat.dto.js';
import { AssistantLocalOnlyGuard } from './assistant-local-only.guard.js';
import { AssistantService } from './assistant.service.js';

@Controller('assistant')
@UseGuards(AssistantLocalOnlyGuard)
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Post('chat')
  chat(@Body() dto: AssistantChatDto) {
    return this.assistant.chat(dto);
  }
}
