// Per-form wording for ticket statuses. FORM-MNT-IT-019 closes with the requester
// acknowledging a test result, so its "Done" reads "รับทราบผลการทดสอบ" everywhere
// (badge, status select, history, PDF report, Excel). The stored value stays "Done".
export const TEST_ACK_FORM_CODE = 'FORM-MNT-IT-019';
export const TEST_ACK_LABEL = 'รับทราบผลการทดสอบ';

export const isTestAckForm = (formCode?: string | null) => formCode === TEST_ACK_FORM_CODE;

/** Label for a "Done" status of this form, or null when the default wording applies. */
export const doneLabelFor = (formCode?: string | null): string | null =>
    isTestAckForm(formCode) ? TEST_ACK_LABEL : null;

/** Status text for exports: the form-specific Done label, otherwise the raw status. */
export const statusTextFor = (status: string, formCode?: string | null): string =>
    (status === 'Done' && doneLabelFor(formCode)) || status;
