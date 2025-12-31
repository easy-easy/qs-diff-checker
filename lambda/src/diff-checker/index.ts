import { Handler } from 'aws-lambda';
import { S3Service } from '../services/s3Service';
import { QuickSightService } from '../services/quicksightService';
import { SNSService } from '../services/snsService';
import { DiffResult, NotificationMessage, EnvironmentVariables } from '../types';

/**
 * 環境変数を取得
 */
function getEnvironmentVariables(): EnvironmentVariables {
  const bucketName = process.env.BUCKET_NAME;
  const snsTopicArn = process.env.SNS_TOPIC_ARN;
  const awsAccountId = process.env.AWS_ACCOUNT_ID;
  const inputPrefix = process.env.INPUT_PREFIX || 'input/';
  const definitionsPrefix = process.env.DEFINITIONS_PREFIX || 'definitions/';

  if (!bucketName || !snsTopicArn || !awsAccountId) {
    throw new Error('Required environment variables are not set');
  }

  return {
    BUCKET_NAME: bucketName,
    SNS_TOPIC_ARN: snsTopicArn,
    AWS_ACCOUNT_ID: awsAccountId,
    INPUT_PREFIX: inputPrefix,
    DEFINITIONS_PREFIX: definitionsPrefix,
  };
}

/**
 * 2つのJSON定義を比較
 */
function hasDefinitionChanged(oldDef: any, newDef: any): boolean {
  // JSON文字列化して比較（順序を考慮するため、ソートは行わない）
  const oldStr = JSON.stringify(oldDef);
  const newStr = JSON.stringify(newDef);
  return oldStr !== newStr;
}

/**
 * 単一の分析の差分をチェック
 */
async function checkAnalysisDiff(
  analysisId: string,
  s3Service: S3Service,
  quicksightService: QuickSightService,
  definitionsPrefix: string
): Promise<DiffResult> {
  try {
    console.log(`Checking analysis: ${analysisId}`);

    // QuickSightから現在の定義を取得
    const currentDefinition = await quicksightService.getAnalysisDefinition(analysisId);

    // S3から既存の定義を取得
    const definitionKey = `${definitionsPrefix}${analysisId}.json`;
    const existingDefinition = await s3Service.getExistingDefinition(definitionKey);

    let hasChange = false;
    let isNew = false;

    if (existingDefinition === null) {
      // 既存定義がない場合は新規
      isNew = true;
      console.log(`Analysis ${analysisId} is new (no existing definition)`);
    } else {
      // 既存定義と比較
      hasChange = hasDefinitionChanged(existingDefinition, currentDefinition);
      console.log(`Analysis ${analysisId} has ${hasChange ? 'changes' : 'no changes'}`);
    }

    // 新しい定義をS3に保存（新規または変更があった場合）
    if (isNew || hasChange) {
      await s3Service.saveDefinition(definitionKey, currentDefinition);
    }

    return {
      analysisId,
      hasChange,
      isNew,
    };
  } catch (error: any) {
    console.error(`Error checking analysis ${analysisId}:`, error);
    return {
      analysisId,
      hasChange: false,
      isNew: false,
      error: error.message || 'Unknown error',
    };
  }
}

/**
 * Lambda handler
 */
export const handler: Handler = async (event, _context) => {
  console.log('Starting QuickSight analysis diff check');
  console.log('Event:', JSON.stringify(event, null, 2));

  try {
    // 環境変数を取得
    const env = getEnvironmentVariables();

    // サービスを初期化
    const s3Service = new S3Service(env.BUCKET_NAME);
    const quicksightService = new QuickSightService(env.AWS_ACCOUNT_ID);
    const snsService = new SNSService(env.SNS_TOPIC_ARN);

    // S3から分析IDリストを取得
    const analysisIdsKey = `${env.INPUT_PREFIX}analysis-ids.txt`;
    console.log(`Fetching analysis IDs from s3://${env.BUCKET_NAME}/${analysisIdsKey}`);
    const analysisIds = await s3Service.getAnalysisIds(analysisIdsKey);
    console.log(`Found ${analysisIds.length} analysis IDs`);

    if (analysisIds.length === 0) {
      console.log('No analysis IDs found, skipping diff check');
      return {
        statusCode: 200,
        body: JSON.stringify({ message: 'No analysis IDs to check' }),
      };
    }

    // 各分析の差分をチェック
    const results: DiffResult[] = [];
    for (const analysisId of analysisIds) {
      const result = await checkAnalysisDiff(
        analysisId,
        s3Service,
        quicksightService,
        env.DEFINITIONS_PREFIX
      );
      results.push(result);
    }

    // 結果を集約
    const notificationMessage: NotificationMessage = {
      changedAnalyses: results
        .filter((r) => r.hasChange && !r.isNew && !r.error)
        .map((r) => r.analysisId),
      newAnalyses: results.filter((r) => r.isNew && !r.error).map((r) => r.analysisId),
      unchangedAnalyses: results
        .filter((r) => !r.hasChange && !r.isNew && !r.error)
        .map((r) => r.analysisId),
      errors: results
        .filter((r) => r.error)
        .map((r) => ({ analysisId: r.analysisId, error: r.error! })),
    };

    // SNS通知を送信
    await snsService.sendNotification(notificationMessage);

    console.log('Diff check completed successfully');
    return {
      statusCode: 200,
      body: JSON.stringify({
        message: 'Diff check completed',
        summary: {
          total: analysisIds.length,
          changed: notificationMessage.changedAnalyses.length,
          new: notificationMessage.newAnalyses.length,
          unchanged: notificationMessage.unchangedAnalyses.length,
          errors: notificationMessage.errors.length,
        },
      }),
    };
  } catch (error: any) {
    console.error('Error in Lambda handler:', error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        message: 'Error during diff check',
        error: error.message,
      }),
    };
  }
};
