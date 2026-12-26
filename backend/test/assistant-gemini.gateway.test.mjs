import assert from 'node:assert/strict';
import test from 'node:test';
import { ServiceUnavailableException } from '@nestjs/common';
import { GoogleGeminiGateway } from '../dist/assistant/assistant-gemini.gateway.js';

function createGateway(timeout) {
  const config = {
    getOrThrow: () => 'SECRET_API_KEY_SENTINEL',
    get: (name) => {
      if (name === 'GEMINI_TIMEOUT_MS') return timeout;
      return undefined;
    },
  };
  return new GoogleGeminiGateway(config);
}

function stubInteraction(gateway, implementation) {
  gateway.client.interactions.create = implementation;
}

test('passes the configured finite timeout to both Interactions API calls', async () => {
  const gateway = createGateway('12345');
  const calls = [];
  stubInteraction(gateway, async (params, options) => {
    calls.push({ params, options });
    return { id: 'interaction', output_text: 'ok', steps: [] };
  });

  await gateway.requestData('private question', [], 'request-1');
  await gateway.answerWithData('private question', [], 'request-1');

  assert.equal(calls.length, 2);
  assert.ok(calls.every((call) => call.options.timeout_ms === 12345));
  assert.ok(calls.every((call) => call.params.stream === false));
});

test('uses a 30000 millisecond default timeout', async () => {
  const gateway = createGateway(undefined);
  let requestOptions;
  stubInteraction(gateway, async (_params, options) => {
    requestOptions = options;
    return { id: 'interaction', output_text: 'ok', steps: [] };
  });

  await gateway.requestData('private question', [], 'request-default');

  assert.equal(requestOptions.timeout_ms, 30000);
});

test('rejects invalid configured timeout values', () => {
  assert.throws(() => createGateway('0'), /GEMINI_TIMEOUT_MS/);
  assert.throws(() => createGateway('not-a-number'), /GEMINI_TIMEOUT_MS/);
});

test('logs only safe timeout classification and correlation data', async () => {
  const gateway = createGateway(undefined);
  const logs = [];
  gateway.logger.error = (entry) => logs.push(JSON.parse(entry));
  const timeoutError = new Error(
    'SECRET_API_KEY_SENTINEL private question and customer data',
  );
  timeoutError.name = 'RequestTimeoutError';
  stubInteraction(gateway, async () => {
    throw timeoutError;
  });

  await assert.rejects(
    gateway.requestData('private question', [], 'request-timeout'),
    ServiceUnavailableException,
  );

  assert.deepEqual(logs, [{
    event: 'assistant.gemini.error',
    requestId: 'request-timeout',
    stage: 'operation_selection',
    category: 'timeout',
  }]);
});

test('distinguishes quota and rate-limit errors using safe structured fields', async () => {
  const cases = [
    {
      name: 'quota',
      error: Object.assign(new Error('private quota error'), {
        status: 429,
        error: { status: 'RESOURCE_EXHAUSTED', message: 'sensitive body' },
      }),
      expectedCategory: 'quota',
    },
    {
      name: 'identified rate limit',
      error: Object.assign(new Error('private rate-limit error'), {
        status: 429,
        error: { status: 'RATE_LIMIT_EXCEEDED', message: 'sensitive body' },
      }),
      expectedCategory: 'rate_limit',
    },
    {
      name: 'rate limit',
      error: Object.assign(new Error('private rate-limit error'), { status: 429 }),
      expectedCategory: 'rate_limit_or_quota',
    },
    {
      name: 'provider permission',
      error: Object.assign(new Error('private authorization error'), { status: 403 }),
      expectedCategory: 'provider_auth_or_permission',
    },
  ];

  for (const [index, testCase] of cases.entries()) {
    const gateway = createGateway(undefined);
    const logs = [];
    gateway.logger.error = (entry) => logs.push(JSON.parse(entry));
    stubInteraction(gateway, async () => {
      throw testCase.error;
    });

    await assert.rejects(
      gateway.requestData('PRIVATE_QUESTION_SENTINEL', [], `request-${index}`),
      ServiceUnavailableException,
    );

    assert.equal(logs[0].category, testCase.expectedCategory, testCase.name);
    assert.equal(logs[0].httpStatus, testCase.error.status);
    const serialized = JSON.stringify(logs);
    assert.equal(serialized.includes('PRIVATE_QUESTION_SENTINEL'), false);
    assert.equal(serialized.includes('sensitive body'), false);
    assert.equal(serialized.includes('SECRET_API_KEY_SENTINEL'), false);
    assert.equal(serialized.includes('private '), false);
  }
});

test('logs a provider connection failure without the raw error message', async () => {
  const gateway = createGateway(undefined);
  const logs = [];
  gateway.logger.error = (entry) => logs.push(JSON.parse(entry));
  stubInteraction(gateway, async () => {
    throw new Error('sensitive network message');
  });

  await assert.rejects(
    gateway.requestData('PRIVATE_QUESTION_SENTINEL', [], 'request-network'),
    ServiceUnavailableException,
  );

  assert.equal(logs[0].category, 'provider_unknown_error');
  assert.equal(JSON.stringify(logs).includes('sensitive network message'), false);
  assert.equal(JSON.stringify(logs).includes('PRIVATE_QUESTION_SENTINEL'), false);
});
