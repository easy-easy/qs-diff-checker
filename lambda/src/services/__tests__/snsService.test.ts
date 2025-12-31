import { describe, it, expect, beforeEach } from 'vitest';
import { mockClient, AwsClientStub } from 'aws-sdk-client-mock';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import { SNSService } from '../snsService';
import { NotificationMessage } from '../../types';

describe('SNSService', () => {
  let snsMock: AwsClientStub<SNSClient>;
  let service: SNSService;
  const topicArn = 'arn:aws:sns:region:account:topic';

  beforeEach(() => {
    snsMock = mockClient(SNSClient);
    service = new SNSService(topicArn);
  });

  it('should send notification successfully', async () => {
    const message: NotificationMessage = {
      changedAnalyses: ['id1'],
      newAnalyses: ['id2'],
      unchangedAnalyses: ['id3'],
      errors: [{ analysisId: 'id4', error: 'some error' }],
    };

    snsMock.on(PublishCommand).resolves({});

    await service.sendNotification(message);

    const call = snsMock.call(0);
    expect(call.args[0].input).toMatchObject({
      TopicArn: topicArn,
    });
    
    // Subject check
    expect(call.args[0].input.Subject).toBe('[QuickSight] 分析定義の変更を検知しました (2件)');
    
    // Body check (partial)
    expect(call.args[0].input.Message).toContain('■ 変更があった分析 (1件)');
    expect(call.args[0].input.Message).toContain('■ 新規分析（既存定義なし） (1件)');
    expect(call.args[0].input.Message).toContain('■ 変更なし (1件)');
    expect(call.args[0].input.Message).toContain('■ エラー (1件)');
  });

  it('should send notification with no changes subject', async () => {
    const message: NotificationMessage = {
      changedAnalyses: [],
      newAnalyses: [],
      unchangedAnalyses: ['id1'],
      errors: [],
    };

    snsMock.on(PublishCommand).resolves({});

    await service.sendNotification(message);

    const call = snsMock.call(0);
    expect(call.args[0].input.Subject).toBe('[QuickSight] 分析定義に変更はありません');
  });

  it('should throw error when SNS fails', async () => {
    const message: NotificationMessage = {
        changedAnalyses: [],
        newAnalyses: [],
        unchangedAnalyses: [],
        errors: [],
    };
    const error = new Error('SNS error');

    snsMock.on(PublishCommand).rejects(error);

    await expect(service.sendNotification(message)).rejects.toThrow('SNS error');
  });
});
