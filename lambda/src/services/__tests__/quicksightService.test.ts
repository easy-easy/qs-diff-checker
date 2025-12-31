import { describe, it, expect, beforeEach } from 'vitest';
import { mockClient, AwsClientStub } from 'aws-sdk-client-mock';
import { QuickSightClient, DescribeAnalysisDefinitionCommand } from '@aws-sdk/client-quicksight';
import { QuickSightService } from '../quicksightService';

describe('QuickSightService', () => {
  let quickSightMock: AwsClientStub<QuickSightClient>;
  let service: QuickSightService;
  const awsAccountId = 'test-account-id';

  beforeEach(() => {
    quickSightMock = mockClient(QuickSightClient);
    service = new QuickSightService(awsAccountId);
  });

  it('should get analysis definition successfully', async () => {
    const analysisId = 'test-analysis-id';
    const mockDefinition = {
      DataSetIdentifierDeclarations: [],
      Sheets: [],
    };

    quickSightMock.on(DescribeAnalysisDefinitionCommand).resolves({
      Definition: mockDefinition,
      Status: 200,
    });

    const result = await service.getAnalysisDefinition(analysisId);

    expect(result).toEqual(mockDefinition);
    expect(quickSightMock.call(0).args[0].input).toEqual({
      AwsAccountId: awsAccountId,
      AnalysisId: analysisId,
    });
  });

  it('should throw error when QuickSight fails', async () => {
    const analysisId = 'test-analysis-id';
    const mockError = new Error('QuickSight error');

    quickSightMock.on(DescribeAnalysisDefinitionCommand).rejects(mockError);

    await expect(service.getAnalysisDefinition(analysisId)).rejects.toThrow('QuickSight error');
  });
});
