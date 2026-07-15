export interface CustomerReturnFinancials {
  returnValue: number;
  dueReduction: number;
  cashRefund: number;
  nextDue: number;
  refundableBaseUnitsAfter: number;
}

export function calculateCustomerReturnFinancials(input: {
  saleTotal: number;
  originallySoldBaseUnits: number;
  alreadyReturnedBaseUnits: number;
  returningBaseUnits: number;
  currentDue: number;
}): CustomerReturnFinancials {
  const refundable = Math.max(
    0,
    input.originallySoldBaseUnits - input.alreadyReturnedBaseUnits,
  );
  if (!Number.isInteger(input.returningBaseUnits) || input.returningBaseUnits <= 0) {
    throw new Error('Return quantity must be a positive whole number.');
  }
  if (input.returningBaseUnits > refundable) {
    throw new Error(`Only ${refundable} loose unit(s) can still be returned.`);
  }
  const returnValue = Number(
    ((Math.max(0, input.saleTotal) * input.returningBaseUnits) /
      Math.max(1, input.originallySoldBaseUnits)).toFixed(2),
  );
  const dueReduction = Math.min(Math.max(0, input.currentDue), returnValue);
  return {
    returnValue,
    dueReduction,
    cashRefund: Number((returnValue - dueReduction).toFixed(2)),
    nextDue: Number((Math.max(0, input.currentDue) - dueReduction).toFixed(2)),
    refundableBaseUnitsAfter: refundable - input.returningBaseUnits,
  };
}

