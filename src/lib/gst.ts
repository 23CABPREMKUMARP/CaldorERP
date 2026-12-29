export interface GstBreakdown {
  taxableValue: number;
  gstRate: number;
  isInterstate: boolean;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalGst: number;
  totalAmount: number;
}

/**
 * Computes Indian GST (CGST + SGST for intrastate, IGST for interstate).
 * Note: Statutory e-Invoicing / IRN / GSTN portal filing requires external GSP integration.
 */
export function calculateIndianGst(
  taxableValue: number,
  gstRate: number,
  orgStateCode = "29",
  customerStateCode = "29"
): GstBreakdown {
  const isInterstate = orgStateCode !== customerStateCode;
  const totalGst = Number(((taxableValue * gstRate) / 100).toFixed(2));
  const cgstAmount = isInterstate ? 0 : Number((totalGst / 2).toFixed(2));
  const sgstAmount = isInterstate ? 0 : Number((totalGst - cgstAmount).toFixed(2));
  const igstAmount = isInterstate ? totalGst : 0;

  return {
    taxableValue: Number(taxableValue.toFixed(2)),
    gstRate,
    isInterstate,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalGst,
    totalAmount: Number((taxableValue + totalGst).toFixed(2)),
  };
}
