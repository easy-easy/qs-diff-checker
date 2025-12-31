import * as cdk from 'aws-cdk-lib';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as iam from 'aws-cdk-lib/aws-iam';
import { Construct } from 'constructs';
import * as path from 'path';

interface QsDiffCheckerStackProps extends cdk.StackProps {
  environment: string;
}

export class QsDiffCheckerStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props: QsDiffCheckerStackProps) {
    super(scope, id, props);

    const { environment } = props;

    // S3バケット
    const bucket = new s3.Bucket(this, 'DataBucket', {
      bucketName: `qs-diff-checker-${environment}-data`,
      versioned: false,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      autoDeleteObjects: false,
      encryption: s3.BucketEncryption.S3_MANAGED,
    });

    // SNSトピック
    const topic = new sns.Topic(this, 'NotificationTopic', {
      topicName: `qs-diff-checker-${environment}-notifications`,
      displayName: 'QuickSight Analysis Diff Checker Notifications',
    });

    // Lambda関数
    // 注意: デプロイ前に lambda ディレクトリで `pnpm install --prod` と `pnpm run build` を実行してください
    const lambdaFunction = new lambda.Function(this, 'DiffCheckerFunction', {
      functionName: `qs-diff-checker-${environment}-function`,
      runtime: lambda.Runtime.NODEJS_20_X,
      handler: 'diff-checker/index.handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '../../lambda'), {
        exclude: ['src', 'tsconfig.json', 'pnpm-lock.yaml', '.gitignore'],
      }),
      timeout: cdk.Duration.minutes(5),
      memorySize: 512,
      environment: {
        BUCKET_NAME: bucket.bucketName,
        SNS_TOPIC_ARN: topic.topicArn,
        AWS_ACCOUNT_ID: this.account,
        INPUT_PREFIX: 'input/',
        DEFINITIONS_PREFIX: 'definitions/',
      },
    });

    // Lambda関数にS3読み取り/書き込み権限を付与
    bucket.grantRead(lambdaFunction, 'input/*');
    bucket.grantReadWrite(lambdaFunction, 'definitions/*');

    // Lambda関数にQuickSight権限を付与
    lambdaFunction.addToRolePolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: ['quicksight:DescribeAnalysisDefinition'],
        resources: [`arn:aws:quicksight:${this.region}:${this.account}:analysis/*`],
      })
    );

    // Lambda関数にSNS発行権限を付与
    topic.grantPublish(lambdaFunction);

    // Save Definitions Lambda関数
    // 注意: デプロイ前に lambda ディレクトリで `pnpm install --prod` と `pnpm run build` を実行してください
    const saveDefinitionsFunction = new lambda.Function(this, 'SaveDefinitionsFunction', {
      functionName: `qs-diff-checker-${environment}-save-definitions`,
      runtime: lambda.Runtime.NODEJS_20_X,
      handler: 'save-definitions/index.handler',
      code: lambda.Code.fromAsset(path.join(__dirname, '../../lambda'), {
        exclude: ['src', 'tsconfig.json', 'pnpm-lock.yaml', '.gitignore'],
      }),
      timeout: cdk.Duration.minutes(5),
      memorySize: 512,
      environment: {
        BUCKET_NAME: bucket.bucketName,
        AWS_ACCOUNT_ID: this.account,
        DEFINITIONS_PREFIX: 'definitions/',
      },
    });

    // Save Definitions Lambda関数にS3書き込み権限を付与
    bucket.grantReadWrite(saveDefinitionsFunction, 'definitions/*');

    // Save Definitions Lambda関数にQuickSight権限を付与
    saveDefinitionsFunction.addToRolePolicy(
      new iam.PolicyStatement({
        effect: iam.Effect.ALLOW,
        actions: ['quicksight:DescribeAnalysisDefinition'],
        resources: [`arn:aws:quicksight:${this.region}:${this.account}:analysis/*`],
      }),
    );

    // EventBridgeスケジュール（毎週月曜日9:00 JST = 日曜日24:00 UTC）
    const rule = new events.Rule(this, 'ScheduleRule', {
      ruleName: `qs-diff-checker-${environment}-schedule`,
      description: 'Trigger QuickSight analysis diff check every Monday at 9:00 JST',
      schedule: events.Schedule.cron({
        minute: '0',
        hour: '0',
        weekDay: 'MON',
      }),
    });

    rule.addTarget(new targets.LambdaFunction(lambdaFunction));

    // 出力
    new cdk.CfnOutput(this, 'BucketName', {
      value: bucket.bucketName,
      description: 'S3 bucket name for analysis IDs and definitions',
    });

    new cdk.CfnOutput(this, 'TopicArn', {
      value: topic.topicArn,
      description: 'SNS topic ARN for notifications',
    });

    new cdk.CfnOutput(this, 'FunctionName', {
      value: lambdaFunction.functionName,
      description: 'Lambda function name (Diff Checker)',
    });

    new cdk.CfnOutput(this, 'SaveDefinitionsFunctionName', {
      value: saveDefinitionsFunction.functionName,
      description: 'Lambda function name (Save Definitions)',
    });

    new cdk.CfnOutput(this, 'ScheduleRuleName', {
      value: rule.ruleName,
      description: 'EventBridge rule name for scheduled execution',
    });
  }
}
