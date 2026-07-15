import {createDocument, nowTimestamp, queryDocuments} from '../firebase/firestoreRest';
import type {ScanHistoryEntry} from '../types';

const COLLECTION = 'scanHistory';

export async function recordScan(input: {
  scannedCode: string;
  scanType: string;
  payloadKind: ScanHistoryEntry['payloadKind'];
  medicineId?: string;
  medicineName?: string;
  resultStatus: ScanHistoryEntry['resultStatus'];
}): Promise<void> {
  await createDocument<Omit<ScanHistoryEntry, 'id'>>(COLLECTION, {
    ...input,
    scannedAt: nowTimestamp(),
  });
}

export async function getRecentScans(limit = 100): Promise<ScanHistoryEntry[]> {
  const documents = await queryDocuments<Omit<ScanHistoryEntry, 'id'>>(COLLECTION, {
    orderBy: [{field: 'scannedAt', direction: 'DESCENDING'}],
    limit,
  });
  return documents.map(document => ({id: document.id, ...document.data}));
}

export const scanService = {getRecentScans, recordScan};

