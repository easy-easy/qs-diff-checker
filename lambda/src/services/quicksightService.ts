import { QuickSightClient, DescribeAnalysisDefinitionCommand } from '@aws-sdk/client-quicksight';

/**
 * QuickSightサービス
 */
export class QuickSightService {
  private client: QuickSightClient;
  private awsAccountId: string;

  constructor(awsAccountId: string) {
    this.client = new QuickSightClient({});
    this.awsAccountId = awsAccountId;
  }

  /**
   * QuickSightから分析定義を取得
   * @param analysisId 分析ID
   * @returns 分析定義のJSON
   */
  async getAnalysisDefinition(analysisId: string): Promise<any> {
    try {
      const command = new DescribeAnalysisDefinitionCommand({
        AwsAccountId: this.awsAccountId,
        AnalysisId: analysisId,
      });

      const response = await this.client.send(command);

      // 定義部分のみを返す
      return response.Definition;
    } catch (error) {
      console.error(`Error getting analysis definition for ${analysisId}:`, error);
      throw error;
    }
  }
}
