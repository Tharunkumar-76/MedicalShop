const PROJECT_ID = "gen-lang-client-0734417538";
const API_KEY = "AIzaSyC6abzW2GnosbBMeiBNHI4EE5b-dLNNdbs";
const BASE_URL = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

const targetCollectionIds = [
  "medicines",
  "batches",
  "sales",
  "distributors",
  "purchases",
  "purchaseInvoices",
  "items"
];

async function getDocsWithAllDescendants(collectionId) {
  const queryUrl = `${BASE_URL}:runQuery?key=${API_KEY}`;
  const queryBody = {
    structuredQuery: {
      from: [
        {
          collectionId,
          allDescendants: true
        }
      ]
    }
  };
  
  try {
    const response = await fetch(queryUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(queryBody)
    });
    
    if (!response.ok) {
      console.error(`Failed to query collection group ${collectionId}: ${response.statusText}`);
      return [];
    }
    
    const data = await response.json();
    if (!Array.isArray(data)) {
      return [];
    }
    
    return data
      .map(row => row.document)
      .filter(doc => !!doc && !!doc.name);
  } catch (err) {
    console.error(`Error querying ${collectionId}:`, err);
    return [];
  }
}

async function run() {
  console.log("Starting full database wipe using collection groups (allDescendants = true)...");
  
  const allDocNames = new Set();
  
  for (const cid of targetCollectionIds) {
    console.log(`Running collection group query for: "${cid}"...`);
    const docs = await getDocsWithAllDescendants(cid);
    console.log(`Found ${docs.length} documents under group "${cid}".`);
    for (const doc of docs) {
      allDocNames.add(doc.name);
    }
  }
  
  const docListToDelete = Array.from(allDocNames);
  if (docListToDelete.length === 0) {
    console.log("No documents found in any collection group. The database is completely clean!");
    return;
  }
  
  console.log(`Total unique documents to delete: ${docListToDelete.length}`);
  
  // Firestore commit allows up to 500 writes in a single request.
  // We will batch the deletions.
  const batchSize = 100;
  for (let i = 0; i < docListToDelete.length; i += batchSize) {
    const batchDocs = docListToDelete.slice(i, i + batchSize);
    console.log(`Deleting batch ${i / batchSize + 1} (${batchDocs.length} docs)...`);
    
    const writes = batchDocs.map(name => ({
      delete: name
    }));
    
    const commitUrl = `${BASE_URL}:commit?key=${API_KEY}`;
    const commitResponse = await fetch(commitUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ writes })
    });
    
    if (commitResponse.ok) {
      console.log(`Successfully completed deletion batch ${i / batchSize + 1}`);
    } else {
      const errorText = await commitResponse.text();
      console.error(`Failed to execute deletion batch ${i / batchSize + 1}:`, errorText);
    }
  }
  
  console.log("Database wipe completed!");
}

run();
