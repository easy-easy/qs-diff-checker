import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import { NotificationMessage } from '../types';

/**
 * SNSサービス
 */
export class SNSService {
  private client: SNSClient;
  private topicArn: string;

  constructor(topicArn: string) {
    this.client = new SNSClient({});
    this.topicArn = topicArn;
  }

  /**
   * SNS経由で通知を送信
   * @param message 通知メッセージ
   */
  async sendNotification(message: NotificationMessage): Promise<void> {
    try {
      const subject = this.createSubject(message);
      const body = this.createMessageBody(message);

      const command = new PublishCommand({
        TopicArn: this.topicArn,
        Subject: subject,
        Message: body,
      });

      await this.client.send(command);
      console.log('Notification sent successfully');
    } catch (error) {
      console.error('Error sending notification:', error);
      throw error;
    }
  }

  /**
   * 通知件名を作成
   */
  private createSubject(message: NotificationMessage): string {
    const totalChanges = message.changedAnalyses.length + message.newAnalyses.length;

    if (totalChanges === 0) {
      return '[QuickSight] 分析定義に変更はありません';
    }

    return `[QuickSight] 分析定義の変更を検知しました (${totalChanges}件)`;
  }

  /**
   * 通知メッセージ本文を作成
   */
  private createMessageBody(message: NotificationMessage): string {
    const lines: string[] = [];

    lines.push('QuickSight分析定義の差分チェック結果');
    lines.push('='.repeat(50));
    lines.push('');

    // 変更があった分析
    if (message.changedAnalyses.length > 0) {
      lines.push(`■ 変更があった分析 (${message.changedAnalyses.length}件)`);
      message.changedAnalyses.forEach((id) => {
        lines.push(`  - ${id}`);
      });
      lines.push('');
    }

    // 新規分析
    if (message.newAnalyses.length > 0) {
      lines.push(`■ 新規分析（既存定義なし） (${message.newAnalyses.length}件)`);
      message.newAnalyses.forEach((id) => {
        lines.push(`  - ${id}`);
      });
      lines.push('');
    }

    // 変更なし
    if (message.unchangedAnalyses.length > 0) {
      lines.push(`■ 変更なし (${message.unchangedAnalyses.length}件)`);
      message.unchangedAnalyses.forEach((id) => {
        lines.push(`  - ${id}`);
      });
      lines.push('');
    }

    // エラー
    if (message.errors.length > 0) {
      lines.push(`■ エラー (${message.errors.length}件)`);
      message.errors.forEach(({ analysisId, error }) => {
        lines.push(`  - ${analysisId}: ${error}`);
      });
      lines.push('');
    }

    lines.push('='.repeat(50));
    lines.push(`実行日時: ${new Date().toISOString()}`);

    return lines.join('\n');
  }
}
