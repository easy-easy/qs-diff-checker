import { describe, it, expect, beforeEach, vi } from 'vitest';
import { handler } from '../index';
import { QuickSightService } from '../../services/quicksightService';
import { S3Service } from '../../services/s3Service';
import { SNSService } from '../../services/snsService';

// Define mocks using vi.hoisted to make them available in vi.mock factory
const mocks = vi.hoisted(() => {
  return {
    getAnalysisIds: vi.fn(),
    getExistingDefinition: vi.fn(),
    saveDefinition: vi.fn(),
    getAnalysisDefinition: vi.fn(),
    sendNotification: vi.fn(),
  };
});

// Mock factories
vi.mock('../../services/quicksightService', () => {
    return {
        QuickSightService: vi.fn().mockImplementation(() => {
            return {
                getAnalysisDefinition: mocks.getAnalysisDefinition
            };
        })
    };
});

vi.mock('../../services/s3Service', () => {
    return {
        S3Service: vi.fn().mockImplementation(() => {
            return {
                getAnalysisIds: mocks.getAnalysisIds,
                getExistingDefinition: mocks.getExistingDefinition,
                saveDefinition: mocks.saveDefinition,
            };
        })
    };
});

vi.mock('../../services/snsService', () => {
    return {
        SNSService: vi.fn().mockImplementation(() => {
            return {
                sendNotification: mocks.sendNotification
            };
        })
    };
});

describe('Diff Checker Handler', () => {

  beforeEach(() => {
    vi.clearAllMocks();

    process.env.AWS_ACCOUNT_ID = '123456789012';
    process.env.BUCKET_NAME = 'test-bucket';
    process.env.SNS_TOPIC_ARN = 'arn:aws:sns:region:account:topic';
    process.env.TARGET_ANALYSIS_IDS_KEY = 'target-analysis-ids.txt';
  });

  it('should process analyses and send notification', async () => {
    // Setup data
    mocks.getAnalysisIds.mockResolvedValue(['analysis-1', 'analysis-2']);
    
    mocks.getAnalysisDefinition.mockImplementation((id: string) => {
      if (id === 'analysis-1') return Promise.resolve({ foo: 'new' });
      if (id === 'analysis-2') return Promise.resolve({ bar: 'same' });
      return Promise.resolve({});
    });

    mocks.getExistingDefinition.mockImplementation((key: string) => {
      if (key.includes('analysis-1')) return Promise.resolve({ foo: 'old' });
      if (key.includes('analysis-2')) return Promise.resolve({ bar: 'same' });
      return Promise.resolve(null);
    });

    await handler({} as any, {} as any, () => {});

    expect(S3Service).toHaveBeenCalled();
    expect(mocks.getAnalysisIds).toHaveBeenCalled();
    expect(mocks.getAnalysisDefinition).toHaveBeenCalledTimes(2);
    expect(mocks.getExistingDefinition).toHaveBeenCalledTimes(2);
    
    expect(mocks.saveDefinition).toHaveBeenCalledTimes(1); 
    expect(mocks.saveDefinition).toHaveBeenCalledWith(expect.stringContaining('analysis-1'), { foo: 'new' });

    expect(mocks.sendNotification).toHaveBeenCalledTimes(1);
    const notificationArg = mocks.sendNotification.mock.calls[0][0];
    expect(notificationArg.changedAnalyses).toContain('analysis-1');
  });

  it('should handle new analysis (no existing definition)', async () => {
    mocks.getAnalysisIds.mockResolvedValue(['analysis-new']);
    mocks.getAnalysisDefinition.mockResolvedValue({ foo: 'bar' });
    mocks.getExistingDefinition.mockResolvedValue(null);

    await handler({} as any, {} as any, () => {});

    expect(mocks.saveDefinition).toHaveBeenCalledTimes(1);
    const notificationArg = mocks.sendNotification.mock.calls[0][0];
    expect(notificationArg.newAnalyses).toContain('analysis-new');
  });

  it('should handle errors during processing', async () => {
    mocks.getAnalysisIds.mockResolvedValue(['analysis-error']);
    mocks.getAnalysisDefinition.mockRejectedValue(new Error('QS Error'));

    await handler({} as any, {} as any, () => {});

    const notificationArg = mocks.sendNotification.mock.calls[0][0];
    expect(notificationArg.errors).toHaveLength(1);
    expect(notificationArg.errors[0].analysisId).toBe('analysis-error');
  });
});
