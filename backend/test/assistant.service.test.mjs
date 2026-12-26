import assert from 'node:assert/strict';
import test from 'node:test';
import { BadRequestException } from '@nestjs/common';
import { AssistantService } from '../dist/assistant/assistant.service.js';
import { AssistantLocalOnlyGuard } from '../dist/assistant/assistant-local-only.guard.js';

function createService({ functionCalls = [], text = '', dataResult = null } = {}) {
  const calls = [];
  const data = {
    execute: async (name, args) => {
      calls.push({ name, args });
      return dataResult;
    },
  };
  const gemini = {
    requestData: async (question, tools) => {
      calls.push({ question, tools });
      return { text, functionCalls };
    },
    answerWithData: async (question, results) => {
      calls.push({ question, results });
      return 'Generated answer';
    },
  };
  return { service: new AssistantService(data, gemini), calls, data, gemini };
}

function captureLogs(service) {
  const entries = [];
  service.logger.log = (entry) => entries.push(JSON.parse(entry));
  return entries;
}

test('executes only the requested allowlisted read operation and returns sources and warnings', async () => {
  const { service, calls } = createService({
    functionCalls: [{
      id: 'call-1',
      name: 'get_sales_summary',
      arguments: { period: '7d' },
    }],
    dataResult: {
      source: { name: 'Reports summary', periodStart: '2026-12-15T18:30:00.000Z' },
      data: { salesTotal: '125.50', grossProfit: '20' },
      warnings: ['One item is missing its historical cost snapshot.'],
    },
  });

  const response = await service.chat({ message: ' How were sales this week? ' });

  assert.equal(response.answer, 'Generated answer');
  assert.equal(response.dataUsed, true);
  assert.equal(response.sources[0].name, 'Reports summary');
  assert.match(response.warnings[0], /historical cost snapshot/);
  assert.deepEqual(calls.find((call) => call.name)?.args, { period: '7d' });
  const tools = calls[0].tools;
  assert.ok(tools.every((tool) => tool.type === 'function'));
  assert.ok(tools.every((tool) => tool.name.startsWith('get_')));
  assert.equal(tools.some((tool) => /create|update|delete|write/i.test(tool.name)), false);
});

test('records correlated stage and total timings without logging request or result data', async () => {
  const { service } = createService({
    functionCalls: [{
      id: 'call-1',
      name: 'get_sales_summary',
      arguments: { period: '7d' },
    }],
    dataResult: {
      source: { name: 'Reports summary' },
      data: { salesTotal: '125.50' },
      warnings: [],
    },
  });
  const logs = captureLogs(service);

  await service.chat({ message: 'SENSITIVE_QUESTION_SENTINEL' });

  const stageLogs = logs.filter((entry) => entry.event === 'assistant.stage');
  assert.deepEqual(
    stageLogs.map((entry) => entry.stage),
    [
      'incoming_request',
      'gemini_operation_selection',
      'data_operation_execution',
      'gemini_final_answer',
      'total_request',
    ],
  );
  assert.ok(stageLogs.every((entry) => Number.isFinite(entry.durationMs)));
  assert.equal(new Set(stageLogs.map((entry) => entry.requestId)).size, 1);
  assert.equal(JSON.stringify(logs).includes('SENSITIVE_QUESTION_SENTINEL'), false);
  assert.equal(JSON.stringify(logs).includes('125.50'), false);
});

test('logs only safe operation-selection diagnostics for each branch', async () => {
  const cases = [
    { text: 'PRIVATE_GENERATED_TEXT', functionCalls: [], branch: 'no_calls_with_text', present: true },
    { text: '', functionCalls: [], branch: 'no_calls_empty_text', present: false },
    {
      text: '',
      functionCalls: [{ id: 'call-1', name: 'get_inventory_summary', arguments: {} }],
      branch: 'valid_calls',
      present: false,
    },
    {
      text: 'PRIVATE_GENERATED_TEXT',
      functionCalls: Array.from({ length: 4 }, (_, index) => ({
        id: `call-${index}`,
        name: 'get_inventory_summary',
        arguments: {},
      })),
      branch: 'too_many_calls',
      present: true,
    },
  ];
  const selectionLogs = [];

  for (const testCase of cases) {
    const { service } = createService(testCase);
    const logs = captureLogs(service);
    const request = service.chat({ message: 'PRIVATE_QUESTION' });
    if (testCase.branch === 'no_calls_empty_text' || testCase.branch === 'too_many_calls') {
      await assert.rejects(request);
    } else {
      await request;
    }
    selectionLogs.push(...logs.filter((entry) => entry.event === 'assistant.operation_selection'));
  }

  assert.deepEqual(
    selectionLogs.map(({ functionCallCount, selectionTextPresent, branch }) => ({
      functionCallCount,
      selectionTextPresent,
      branch,
    })),
    [
      { functionCallCount: 0, selectionTextPresent: true, branch: 'no_calls_with_text' },
      { functionCallCount: 0, selectionTextPresent: false, branch: 'no_calls_empty_text' },
      { functionCallCount: 1, selectionTextPresent: false, branch: 'valid_calls' },
      { functionCallCount: 4, selectionTextPresent: true, branch: 'too_many_calls' },
    ],
  );
  const serializedLogs = JSON.stringify(selectionLogs);
  assert.equal(serializedLogs.includes('PRIVATE_GENERATED_TEXT'), false);
  assert.equal(serializedLogs.includes('PRIVATE_QUESTION'), false);
});

test('records timing and total duration when each asynchronous stage fails', async () => {
  const selection = createService();
  const selectionLogs = captureLogs(selection.service);
  selection.gemini.requestData = async () => {
    throw new Error('SENSITIVE_PROMPT_SENTINEL');
  };
  await assert.rejects(
    selection.service.chat({ message: 'SENSITIVE_QUESTION_SENTINEL' }),
  );
  assert.ok(selectionLogs.some(
    (entry) => entry.stage === 'gemini_operation_selection' && entry.outcome === 'failure',
  ));
  assert.ok(selectionLogs.some((entry) => entry.stage === 'total_request'));

  const data = createService({
    functionCalls: [{ id: 'call-1', name: 'get_sales_summary', arguments: { period: '7d' } }],
  });
  const dataLogs = captureLogs(data.service);
  data.data.execute = async () => {
    throw new Error('SENSITIVE_DATABASE_RESULT_SENTINEL');
  };
  await assert.rejects(data.service.chat({ message: 'another sensitive question' }));
  assert.ok(dataLogs.some(
    (entry) => entry.stage === 'data_operation_execution' && entry.outcome === 'failure',
  ));
  assert.ok(dataLogs.some((entry) => entry.stage === 'total_request'));

  const finalAnswer = createService({
    functionCalls: [{ id: 'call-1', name: 'get_sales_summary', arguments: { period: '7d' } }],
    dataResult: {
      source: { name: 'Reports summary' },
      data: {},
      warnings: [],
    },
  });
  const finalLogs = captureLogs(finalAnswer.service);
  finalAnswer.gemini.answerWithData = async () => {
    throw new Error('SENSITIVE_PROVIDER_ERROR_SENTINEL');
  };
  await assert.rejects(finalAnswer.service.chat({ message: 'another question' }));
  assert.ok(finalLogs.some(
    (entry) => entry.stage === 'gemini_final_answer' && entry.outcome === 'failure',
  ));
  assert.ok(finalLogs.some((entry) => entry.stage === 'total_request'));

  const allLogs = JSON.stringify([...selectionLogs, ...dataLogs, ...finalLogs]);
  assert.equal(allLogs.includes('SENSITIVE_'), false);
});

test('answers general questions without claiming database data was used', async () => {
  const { service, calls } = createService({
    text: 'A kirana shop is a neighborhood grocery store.',
  });

  const response = await service.chat({ message: 'What does kirana mean?' });

  assert.equal(response.answer, 'A kirana shop is a neighborhood grocery store.');
  assert.equal(response.dataUsed, false);
  assert.deepEqual(response.sources, []);
  assert.equal(calls.some((call) => call.name), false);
});

test('does not execute an unrecognized model-proposed function', async () => {
  const { service, calls } = createService({
    functionCalls: [{
      id: 'call-unknown',
      name: 'delete_all_products',
      arguments: {},
    }],
  });

  const response = await service.chat({ message: 'Please clear the product list.' });

  assert.equal(response.dataUsed, false);
  assert.match(response.warnings[0], /unavailable/);
  const resultCall = calls.find((call) => call.question && call.results);
  assert.equal(resultCall.results[0].result.error, 'This data operation is not available.');
  assert.equal(calls.some((call) => call.name === 'delete_all_products'), true);
});

test('rejects excessive function calls before reading data', async () => {
  const { service, calls } = createService({
    functionCalls: Array.from({ length: 4 }, (_, index) => ({
      id: `call-${index}`,
      name: 'get_inventory_summary',
      arguments: {},
    })),
  });

  await assert.rejects(
    service.chat({ message: 'Tell me everything about the shop.' }),
    BadRequestException,
  );
  assert.equal(calls.some((call) => call.name), false);
});

test('rejects blank and oversized messages', async () => {
  const { service, calls } = createService();
  const logs = captureLogs(service);
  await assert.rejects(service.chat({ message: '  ' }), BadRequestException);
  await assert.rejects(service.chat({ message: 'x'.repeat(1001) }), BadRequestException);
  assert.equal(calls.length, 0);
  assert.equal(logs.filter((entry) => entry.stage === 'total_request').length, 2);
  assert.ok(logs.filter((entry) => entry.stage === 'incoming_request')
    .every((entry) => entry.outcome === 'failure'));
});

test('local-only guard permits loopback and blocks remote clients', () => {
  const guard = new AssistantLocalOnlyGuard();
  const contextFor = (remoteAddress, headers = {}) => ({
    switchToHttp: () => ({
      getRequest: () => ({ socket: { remoteAddress }, headers }),
    }),
  });

  assert.equal(guard.canActivate(contextFor('127.0.0.1')), true);
  assert.equal(guard.canActivate(contextFor('::ffff:127.0.0.1')), true);
  assert.equal(guard.canActivate(contextFor('127.0.0.1', { origin: 'http://localhost:4200' })), true);
  assert.throws(() => guard.canActivate(contextFor('192.168.1.25')));
  assert.throws(() =>
    guard.canActivate(contextFor('127.0.0.1', { origin: 'https://untrusted.example' })),
  );
  assert.throws(() =>
    guard.canActivate(contextFor('127.0.0.1', { 'x-forwarded-for': '203.0.113.8' })),
  );
});
