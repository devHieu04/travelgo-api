export function sandbox() {
  const {
    NODE_ENV,
    SEPAY_SANDBOX,
    SEPAY_TEST_ACCOUNT: account,
    SEPAY_WEBHOOK_SECRET: secret,
  } = process.env;
  if (SEPAY_SANDBOX !== 'true') return null;
  if (NODE_ENV === 'production' || !account?.trim() || !secret?.trim())
    throw new Error(
      'SePay Sandbox cần môi trường thử nghiệm, tài khoản test và khoá webhook.',
    );
  return { account: account.trim(), secret };
}
