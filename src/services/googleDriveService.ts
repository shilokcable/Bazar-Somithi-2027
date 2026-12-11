export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
  iconLink?: string;
}

export interface DriveAboutInfo {
  user?: {
    displayName: string;
    emailAddress: string;
    photoLink?: string;
  };
  storageQuota?: {
    limit: string;
    usage: string;
    usageInDrive: string;
  };
}

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';

// List files from Google Drive
export const listDriveFiles = async (
  accessToken: string,
  pageSize: number = 20,
  query?: string
): Promise<DriveFile[]> => {
  const params = new URLSearchParams({
    pageSize: String(pageSize),
    fields: 'files(id, name, mimeType, size, modifiedTime, webViewLink, iconLink)',
    orderBy: 'modifiedTime desc'
  });

  if (query) {
    params.append('q', query);
  }

  const res = await fetch(`${DRIVE_API_BASE}/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json'
    }
  });

  if (!res.ok) {
    const errorText = await res.text();
    throw new Error(`Google Drive এর ফাইল ফেচ ব্যর্থ: ${res.status} ${errorText}`);
  }

  const data = await res.json();
  return data.files || [];
};

// Get User Drive Profile & Storage Quota
export const getDriveAbout = async (accessToken: string): Promise<DriveAboutInfo> => {
  const res = await fetch(`${DRIVE_API_BASE}/about?fields=user,storageQuota`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json'
    }
  });

  if (!res.ok) {
    throw new Error('ড্রাইভ তথ্য পাওয়া যায়নি');
  }

  return await res.json();
};

// Create a backup file (JSON or text) in user's Google Drive
export const uploadBackupToDrive = async (
  accessToken: string,
  fileName: string,
  content: string,
  mimeType: string = 'application/json'
): Promise<DriveFile> => {
  const metadata = {
    name: fileName,
    mimeType: mimeType,
    description: 'শিলক বাজার ব্যবসায়ী সমিতি-২০২৭ স্বয়ংক্রিয় ব্যাকআপ'
  };

  const boundary = '-------sbbs_somiti_boundary_' + Math.random().toString(36).substring(2);
  const delimiter = `\r\n--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;

  const multipartRequestBody =
    delimiter +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) +
    delimiter +
    `Content-Type: ${mimeType}\r\n\r\n` +
    content +
    closeDelimiter;

  const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,size,modifiedTime', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`
    },
    body: multipartRequestBody
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`ড্রাইভে ব্যাকআপ আপলোড ব্যর্থ হয়েছে: ${errText}`);
  }

  return await res.json();
};

// Delete a file with explicit user confirmation
export const deleteDriveFile = async (
  accessToken: string,
  fileId: string
): Promise<boolean> => {
  const res = await fetch(`${DRIVE_API_BASE}/files/${fileId}`, {
    method: 'DELETE',
    headers: {
      Authorization: `Bearer ${accessToken}`
    }
  });

  if (!res.ok && res.status !== 204) {
    throw new Error(`ড্রাইভ ফাইল মুছা যায়নি: ${res.statusText}`);
  }

  return true;
};
