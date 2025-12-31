import { describe, it, expect, beforeEach } from 'vitest';
import { mockClient, AwsClientStub } from 'aws-sdk-client-mock';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { QuickSightClient, DescribeAnalysisDefinitionCommand } from '@aws-sdk/client-quicksight';
import { handler } from '../index';

describe('Save Definitions Handler', () => {
  let s3Mock: AwsClientStub<S3Client>;
  let qsMock: AwsClientStub<QuickSightClient>;

  beforeEach(() => {
    s3Mock = mockClient(S3Client);
    qsMock = mockClient(QuickSightClient);

    // Environment variables
    process.env.AWS_ACCOUNT_ID = '123456789012';
    process.env.BUCKET_NAME = 'test-bucket';
    process.env.DEFINITIONS_PREFIX = 'definitions/';
  });

  it('should save definitions for provided analysis IDs', async () => {
    const analysisIds = ['analysis-1', 'analysis-2'];
    const mockDefinition = { foo: 'bar' };

    qsMock.on(DescribeAnalysisDefinitionCommand).resolves({
      Definition: mockDefinition,
      Status: 200,
    });
    s3Mock.on(PutObjectCommand).resolves({});

    const result = await handler({ analysisIds } as any, {} as any, () => {});

    expect(result).toMatchObject({
      statusCode: 200,
    });
    
    // Check body content
    const body = JSON.parse((result as any).body);
    expect(body.message).toBe('Save definitions completed');
    expect(body.summary.succeeded).toBe(2);
    expect(body.summary.failed).toBe(0);

    // Verify S3 calls
    expect(s3Mock.calls()).toHaveLength(2);
    expect(qsMock.calls()).toHaveLength(2);
    
    // Check specific call arguments
    const putCall0 = s3Mock.call(0).args[0].input;
    expect(putCall0.Bucket).toBe('test-bucket');
    expect(putCall0.Key).toContain('analysis-1.json');
  });

  it('should handle partial failures', async () => {
    const analysisIds = ['analysis-success', 'analysis-fail'];

    qsMock.on(DescribeAnalysisDefinitionCommand).callsFake((input) => {
        if (input.AnalysisId === 'analysis-fail') {
            return Promise.reject(new Error('Fail'));
        }
        return Promise.resolve({ Definition: { foo: 'bar' } });
    });
    s3Mock.on(PutObjectCommand).resolves({});

    const result = await handler({ analysisIds } as any, {} as any, () => {});
    
    const body = JSON.parse((result as any).body);
    expect(body.summary.succeeded).toBe(1);
    expect(body.summary.failed).toBe(1);
    expect(body.results.find((r: any) => r.analysisId === 'analysis-fail').success).toBe(false);
  });

  it('should return 500 if analysisIds are missing', async () => {
    const result = await handler({} as any, {} as any, () => {});
    
    expect(result).toMatchObject({
        statusCode: 500,
    });
    
    const body = JSON.parse((result as any).body);
    expect(body.error).toBe('Invalid event: analysisIds must be an array');
  });
});
