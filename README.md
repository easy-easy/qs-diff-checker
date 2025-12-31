# QuickSight Analysis Diff Checker

QuickSightの分析定義の変更を検知し、SNS経由で通知するシステムです。

## 概要

このシステムは以下の機能を提供します:

- S3に配置された分析IDリストを読み込み
- QuickSightから各分析の定義を取得
- 既存の定義と比較して変更を検知
- 変更があった分析、新規分析をSNS経由で通知
- 毎週月曜日9:00（JST）に自動実行

## アーキテクチャ

- **S3**: 分析IDリストと分析定義JSONの保存
- **Lambda**: 差分チェック処理の実行
- **SNS**: 通知の送信
- **EventBridge**: スケジュール実行（毎週月曜日9:00 JST）

## 前提条件

- Node.js 20以上
- PNPM
- AWS CLI設定済み
- AWS CDK CLI (`pnpm install -g aws-cdk`)

## セットアップ

### 1. 依存パッケージのインストール

```bash
# ルートディレクトリ（CDK）
pnpm install

# Lambda関数（本番用依存関係のみ）
cd lambda
pnpm install --prod
cd ..
```

### 2. ビルド

```bash
# CDKのビルド
pnpm run build

# Lambda関数のビルド
cd lambda
pnpm run build
cd ..
```

## デプロイ

### デプロイ前の準備

> [!IMPORTANT]
> デプロイ前に、Lambda関数のビルドが必要です。

```bash
# Lambda関数のビルド（本番用依存関係のみ）
cd lambda
pnpm install --prod
pnpm run build
cd ..

# CDKのビルド
pnpm run build
```

### 環境の指定

デプロイ時に環境名（`dev`/`stg`/`prd`）を指定する必要があります:

```bash
# dev環境にデプロイ
pnpm cdk synth -c env=dev
pnpm cdk deploy -c env=dev

# stg環境にデプロイ
pnpm cdk deploy -c env=stg

# prd環境にデプロイ
pnpm cdk deploy -c env=prd
```

### デプロイ後の設定

#### 1. SNSサブスクリプションの設定

デプロイ後、AWS ConsoleでSNSトピックにメールアドレスをサブスクライブします:

1. AWS Console → SNS → Topics
2. `qs-diff-checker-{env}-notifications` を選択
3. "Create subscription" をクリック
4. Protocol: Email
5. Endpoint: 通知先メールアドレス
6. 確認メールが届くので、リンクをクリックして承認

#### 2. 分析IDリストの配置

S3バケットに分析IDリストを配置します:

```bash
# 例: dev環境の場合
aws s3 cp analysis-ids.txt s3://qs-diff-checker-dev-data/input/analysis-ids.txt
```

`analysis-ids.txt` の形式:

```
analysis-id-1
analysis-id-2
analysis-id-3
```

## 使用方法

### 手動実行

AWS ConsoleまたはCLIからLambda関数を手動実行できます:

```bash
aws lambda invoke \
  --function-name qs-diff-checker-dev-function \
  --payload '{}' \
  response.json

cat response.json
```

### スケジュール実行

EventBridgeルールにより、毎週月曜日9:00（JST）に自動実行されます。

## 通知内容

SNS通知には以下の情報が含まれます:

- **変更があった分析**: 既存定義から変更があった分析ID一覧
- **新規分析**: 既存定義が存在しない分析ID一覧
- **変更なし**: 変更がなかった分析ID一覧
- **エラー**: 処理中にエラーが発生した分析ID一覧

## プロジェクト構成

```
qs-diff-checker/
├── bin/
│   └── app.ts                    # CDK app entry point
├── lib/
│   └── qs-diff-checker-stack.ts  # CDK stack definition
├── lambda/
│   ├── src/
│   │   ├── diff-checker/
│   │   │   └── index.ts          # Diff Checker Lambda handler
│   │   ├── save-definitions/
│   │   │   └── index.ts          # Save Definitions Lambda handler
│   │   ├── services/
│   │   │   ├── s3Service.ts      # S3操作
│   │   │   ├── quicksightService.ts  # QuickSight操作
│   │   │   └── snsService.ts     # SNS通知
│   │   └── types/
│   │       └── index.ts          # 型定義
│   ├── package.json
│   └── tsconfig.json
├── package.json
├── tsconfig.json
├── cdk.json
└── README.md
```

## Lambda関数

### 1. Diff Checker（差分チェック）

- **関数名**: `qs-diff-checker-{env}-function`
- **実行トリガー**: EventBridge（毎週月曜日9:00 JST）
- **機能**:
  - S3から分析IDリストを取得
  - QuickSightから各分析の定義を取得
  - 既存定義と比較して変更を検知
  - SNS経由で通知

### 2. Save Definitions（定義保存）

- **関数名**: `qs-diff-checker-{env}-save-definitions`
- **実行トリガー**: 手動実行（パラメータ指定）
- **機能**:
  - パラメータで指定された分析IDの定義を取得
  - S3に定義を保存（既存ファイルは上書き）

**実行例**:
```bash
aws lambda invoke \
  --function-name qs-diff-checker-dev-save-definitions \
  --payload '{"analysisIds":["analysis-id-1","analysis-id-2"]}' \
  response.json

cat response.json
```

## リソース命名規則

すべてのリソースは `{システム名}-{環境名}-{用途}` の形式で命名されます:

- S3バケット: `qs-diff-checker-{env}-data`
- Lambda関数（Diff Checker）: `qs-diff-checker-{env}-function`
- Lambda関数（Save Definitions）: `qs-diff-checker-{env}-save-definitions`
- SNSトピック: `qs-diff-checker-{env}-notifications`
- EventBridgeルール: `qs-diff-checker-{env}-schedule`

## トラブルシューティング

### Lambda関数のログ確認

```bash
aws logs tail /aws/lambda/qs-diff-checker-dev-function --follow
```

### S3バケットの内容確認

```bash
# 分析IDリスト
aws s3 cp s3://qs-diff-checker-dev-data/input/analysis-ids.txt -

# 保存された定義
aws s3 ls s3://qs-diff-checker-dev-data/definitions/
```

## 削除

環境を削除する場合:

```bash
pnpm cdk destroy -c env=dev
```

**注意**: S3バケットは `RETAIN` ポリシーで保護されているため、手動で削除する必要があります。

## ライセンス

MIT
