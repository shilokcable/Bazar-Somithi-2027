import React, { useState, useEffect } from 'react';
import { useSomiti } from '../../context/SomitiContext';
import { 
  signInWithGoogle, 
  googleSignOut, 
  initAuth, 
  getCachedAccessToken 
} from '../../services/firebaseAuth';
import { 
  listDriveFiles, 
  getDriveAbout, 
  uploadBackupToDrive, 
  deleteDriveFile, 
  DriveFile, 
  DriveAboutInfo 
} from '../../services/googleDriveService';
import { 
  Cloud, 
  HardDrive, 
  Upload, 
  FileText, 
  RefreshCw, 
  Trash2, 
  ExternalLink, 
  CheckCircle, 
  AlertTriangle, 
  ShieldCheck, 
  User as UserIcon, 
  LogOut,
  FolderArchive,
  Search,
  Lock
} from 'lucide-react';
import { User } from 'firebase/auth';

export const GoogleDriveView: React.FC = () => {
  const { members, collections, loans, notices, selectedDate } = useSomiti();
  const [googleUser, setGoogleUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(getCachedAccessToken());
  const [loading, setLoading] = useState<boolean>(false);
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [aboutInfo, setAboutInfo] = useState<DriveAboutInfo | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [deleteModalFile, setDeleteModalFile] = useState<DriveFile | null>(null);
  const [isBackingUp, setIsBackingUp] = useState<boolean>(false);

  // Initialize auth listener
  useEffect(() => {
    const unsubscribe = initAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
        setAuthChecking(false);
      },
      () => {
        setGoogleUser(null);
        setAccessToken(null);
        setAuthChecking(false);
      }
    );
    return () => unsubscribe();
  }, []);

  // When token is available, load files and about info
  const refreshDriveData = async (tokenToUse?: string) => {
    const token = tokenToUse || accessToken || getCachedAccessToken();
    if (!token) return;

    setLoading(true);
    setStatusMsg(null);
    try {
      const [driveFiles, about] = await Promise.all([
        listDriveFiles(token, 25),
        getDriveAbout(token).catch(() => null)
      ]);
      setFiles(driveFiles);
      if (about) setAboutInfo(about);
    } catch (err: any) {
      console.error(err);
      setStatusMsg({ text: err.message || 'ড্রাইভের ফাইল লোড ব্যর্থ হয়েছে', type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (accessToken) {
      refreshDriveData(accessToken);
    }
  }, [accessToken]);

  // Handle Google Sign in
  const handleGoogleSignIn = async () => {
    setLoading(true);
    setStatusMsg(null);
    try {
      const res = await signInWithGoogle();
      setGoogleUser(res.user);
      setAccessToken(res.accessToken);
      setStatusMsg({ text: `সফলভাবে গুগল ড্রাইভে সাইন ইন হয়েছে (${res.user.email})!`, type: 'success' });
      await refreshDriveData(res.accessToken);
    } catch (err: any) {
      console.error(err);
      setStatusMsg({ text: `গুগল সাইন ইন ব্যর্থ: ${err.message || 'অনুমোদন প্রত্যাখ্যান করা হয়েছে'}`, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  // Handle Sign out
  const handleSignOut = async () => {
    await googleSignOut();
    setGoogleUser(null);
    setAccessToken(null);
    setFiles([]);
    setAboutInfo(null);
    setStatusMsg({ text: 'গুগল ড্রাইভ থেকে সাইন আউট সম্পন্ন হয়েছে।', type: 'info' });
  };

  // Create full JSON backup of the somiti database and upload to Drive
  const handleCreateSomitiBackup = async () => {
    const token = accessToken || getCachedAccessToken();
    if (!token) {
      setStatusMsg({ text: 'দয়া করে প্রথমে গুগল একাউন্টে সাইন ইন করুন', type: 'error' });
      return;
    }

    setIsBackingUp(true);
    setStatusMsg(null);

    try {
      const backupData = {
        somitiName: 'শিলক বাজার ব্যবসায়ী সমিতি-২০২৭',
        backupDate: new Date().toISOString(),
        selectedWorkingDate: selectedDate,
        stats: {
          totalMembers: members.length,
          totalCollectionsCount: collections.length,
          totalLoansCount: loans.length,
        },
        members,
        collections,
        loans,
        notices
      };

      const dateClean = new Date().toISOString().split('T')[0];
      const timeClean = new Date().toTimeString().split(' ')[0].replace(/:/g, '-');
      const fileName = `SBBS_2027_Backup_${dateClean}_${timeClean}.json`;
      const jsonContent = JSON.stringify(backupData, null, 2);

      const uploaded = await uploadBackupToDrive(token, fileName, jsonContent, 'application/json');
      setStatusMsg({
        text: `আলহামদুলিল্লাহ! সমিতির সম্পূর্ণ ডাটা ব্যাকআপ সফলভাবে আপনার গুগল ড্রাইভে সংরক্ষিত হয়েছে (${uploaded.name})।`,
        type: 'success'
      });
      await refreshDriveData(token);
    } catch (err: any) {
      console.error(err);
      setStatusMsg({ text: `ব্যাকআপ আপলোড ব্যর্থ: ${err.message}`, type: 'error' });
    } finally {
      setIsBackingUp(false);
    }
  };

  // Handle file deletion with mandatory user confirmation modal
  const handleConfirmDelete = async () => {
    if (!deleteModalFile) return;
    const token = accessToken || getCachedAccessToken();
    if (!token) return;

    setLoading(true);
    try {
      await deleteDriveFile(token, deleteModalFile.id);
      setStatusMsg({
        text: `ফাইল "${deleteModalFile.name}" সফলভাবে আপনার গুগল ড্রাইভ থেকে মুছে ফেলা হয়েছে।`,
        type: 'info'
      });
      setDeleteModalFile(null);
      await refreshDriveData(token);
    } catch (err: any) {
      setStatusMsg({ text: `ফাইল মুছা ব্যর্থ হয়েছে: ${err.message}`, type: 'error' });
    } finally {
      setLoading(false);
    }
  };

  const filteredFiles = files.filter(f => 
    !searchQuery || f.name.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const formatFileSize = (bytes?: string) => {
    if (!bytes) return 'N/A';
    const num = parseInt(bytes, 10);
    if (isNaN(num)) return bytes;
    if (num < 1024) return `${num} B`;
    if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
    return `${(num / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="space-y-6">
      {/* 1. HEADER HERO CARD */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden border border-blue-700/40">
        <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-blue-400/20 border border-blue-400/40 rounded-full text-blue-300 text-xs font-bold">
              <Cloud className="w-3.5 h-3.5" />
              <span>গুগল ড্রাইভ ক্লাউড ব্যাকআপ ও ফাইল পোর্টাল</span>
            </div>
            <h2 className="text-xl sm:text-3xl font-black text-white">
              Google Drive ইন্টিগ্রেশন
            </h2>
            <p className="text-blue-100 text-xs sm:text-sm leading-relaxed">
              শিলক বাজার ব্যবসায়ী সমিতির সম্পূর্ণ ডাটাবেজ (সদস্য, দৈনিক কিস্তি আদায়, ঋণ হিসাব) আপনার ব্যক্তিগত গুগল ড্রাইভে নিরাপদ ব্যাকআপ হিসেবে এক ক্লিকে সংরক্ষণ করুন।
            </p>
          </div>

          {/* Right Action: Sign In or Profile */}
          <div className="flex-shrink-0 w-full md:w-auto">
            {!accessToken || !googleUser ? (
              <button
                onClick={handleGoogleSignIn}
                disabled={loading}
                className="w-full md:w-auto flex items-center justify-center gap-3 px-6 py-3 rounded-2xl bg-white hover:bg-slate-100 text-slate-800 font-extrabold text-xs sm:text-sm shadow-xl transition active:scale-95 disabled:opacity-60 cursor-pointer"
              >
                {/* Official Google Color SVG */}
                <svg className="w-5 h-5 flex-shrink-0" viewBox="0 0 48 48">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                </svg>
                <span>{loading ? 'কানেক্ট হচ্ছে...' : 'Sign in with Google'}</span>
              </button>
            ) : (
              <div className="bg-white/10 backdrop-blur-md p-3.5 rounded-2xl border border-white/20 space-y-2">
                <div className="flex items-center gap-3">
                  {googleUser.photoURL ? (
                    <img src={googleUser.photoURL} alt="User" className="w-10 h-10 rounded-full border border-white/40" />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-blue-500 text-white flex items-center justify-center font-bold">
                      <UserIcon className="w-5 h-5" />
                    </div>
                  )}
                  <div className="text-left">
                    <span className="font-bold text-sm block text-white truncate max-w-[180px]">
                      {googleUser.displayName || 'গুগল ইউজার'}
                    </span>
                    <span className="text-[11px] text-blue-200 block truncate max-w-[180px]">
                      {googleUser.email}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/15">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
                    <CheckCircle className="w-3.5 h-3.5" />
                    ড্রাইভ সংযুক্ত
                  </span>
                  <button
                    onClick={handleSignOut}
                    className="text-[11px] font-bold text-rose-300 hover:text-white flex items-center gap-1 transition"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    সাইন আউট
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* STATUS BANNER */}
      {statusMsg && (
        <div className={`p-4 rounded-2xl border text-xs sm:text-sm font-bold flex items-center gap-2 animate-in fade-in ${
          statusMsg.type === 'success' 
            ? 'bg-emerald-50 border-emerald-300 text-emerald-900' 
            : statusMsg.type === 'error'
            ? 'bg-rose-50 border-rose-300 text-rose-900'
            : 'bg-blue-50 border-blue-300 text-blue-900'
        }`}>
          {statusMsg.type === 'success' && <CheckCircle className="w-4 h-4 text-emerald-600 flex-shrink-0" />}
          {statusMsg.type === 'error' && <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0" />}
          {statusMsg.type === 'info' && <Cloud className="w-4 h-4 text-blue-600 flex-shrink-0" />}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* 2. BACKUP ACTION CARD */}
      {accessToken && (
        <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="font-extrabold text-sm sm:text-base text-slate-900 flex items-center gap-2">
              <FolderArchive className="w-4 h-4 text-blue-600" />
              <span>সমিতির সম্পূর্ণ ক্লাউড ব্যাকআপ তৈরি করুন</span>
            </h3>
            <p className="text-xs text-slate-500">
              বর্তমান {members.length} জন সদস্য, {collections.length}টি কালেকশন রসিদ এবং {loans.length}টি ০% ঋণ খতিয়ানের একটি ডেটেড JSON ব্যাকআপ আপনার ড্রাইভে জমা হবে।
            </p>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              onClick={handleCreateSomitiBackup}
              disabled={isBackingUp}
              className="flex-1 sm:flex-initial px-5 py-2.5 bg-gradient-to-r from-blue-700 to-indigo-800 hover:from-blue-800 hover:to-indigo-900 text-white font-extrabold text-xs sm:text-sm rounded-xl shadow-md transition active:scale-95 flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>{isBackingUp ? 'ড্রাইভে আপলোড হচ্ছে...' : 'Google Drive এ ব্যাকআপ নিন'}</span>
            </button>
            <button
              onClick={() => refreshDriveData()}
              disabled={loading}
              className="p-2.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl transition"
              title="ফাইল তালিকা রিফ্রেশ করুন"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      )}

      {/* 3. GOOGLE DRIVE FILES LIST */}
      {accessToken ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden space-y-4 p-5">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div>
              <h3 className="font-extrabold text-sm sm:text-base text-slate-900 flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-slate-700" />
                <span>আপনার Google Drive এর ফাইলসমূহ ({files.length} টি)</span>
              </h3>
              <p className="text-xs text-slate-500">
                আপনার ড্রাইভে থাকা সাম্প্রতিক ফাইল ও ব্যাকআপ তালিকা
              </p>
            </div>

            <div className="relative w-full sm:w-72">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ফাইল খুঁজুন..."
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {loading ? (
            <div className="p-12 text-center text-slate-400 space-y-2">
              <RefreshCw className="w-6 h-6 animate-spin mx-auto text-blue-600" />
              <p className="text-xs font-bold">Google Drive থেকে ফাইল তালিকা লোড হচ্ছে...</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200">
                  <tr>
                    <th className="p-3">ফাইলের নাম</th>
                    <th className="p-3">ফাইলের ধরন</th>
                    <th className="p-3 text-right">সাইজ</th>
                    <th className="p-3">সর্বশেষ পরিবর্তন</th>
                    <th className="p-3 text-center">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredFiles.map((file) => {
                    const isSomitiBackup = file.name.startsWith('SBBS_') || file.name.includes('Backup');
                    return (
                      <tr key={file.id} className={`hover:bg-slate-50/80 ${isSomitiBackup ? 'bg-blue-50/30' : ''}`}>
                        <td className="p-3 font-semibold text-slate-900 flex items-center gap-2">
                          <FileText className={`w-4 h-4 flex-shrink-0 ${isSomitiBackup ? 'text-blue-600' : 'text-slate-400'}`} />
                          <span className="truncate max-w-xs sm:max-w-md" title={file.name}>
                            {file.name}
                          </span>
                          {isSomitiBackup && (
                            <span className="bg-blue-100 text-blue-800 text-[10px] font-extrabold px-1.5 py-0.5 rounded">
                              সমিতি ব্যাকআপ
                            </span>
                          )}
                        </td>
                        <td className="p-3 font-mono text-[11px] text-slate-500">
                          {file.mimeType.split('.').pop()?.split('/').pop() || file.mimeType}
                        </td>
                        <td className="p-3 text-right font-mono text-slate-600">
                          {formatFileSize(file.size)}
                        </td>
                        <td className="p-3 text-slate-500 text-[11px]">
                          {file.modifiedTime ? new Date(file.modifiedTime).toLocaleDateString('bn-BD') : 'N/A'}
                        </td>
                        <td className="p-3 text-center">
                          <div className="flex items-center justify-center gap-2">
                            {file.webViewLink && (
                              <a
                                href={file.webViewLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1.5 bg-slate-100 hover:bg-blue-100 text-slate-600 hover:text-blue-700 rounded-lg transition"
                                title="ড্রাইভে ওপেন করুন"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                            )}
                            <button
                              onClick={() => setDeleteModalFile(file)}
                              className="p-1.5 bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-700 rounded-lg transition"
                              title="ফাইল মুছুন"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {filteredFiles.length === 0 && (
                <div className="p-8 text-center text-slate-400 space-y-1">
                  <p className="font-bold text-xs">কোনো ফাইল পাওয়া যায়নি</p>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* Sign-in prompt card when not signed in */
        <div className="bg-white rounded-3xl p-8 sm:p-12 border border-slate-200 text-center space-y-4 shadow-xs">
          <div className="w-16 h-16 rounded-3xl bg-blue-50 text-blue-600 mx-auto flex items-center justify-center shadow-inner">
            <Cloud className="w-8 h-8" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h3 className="font-extrabold text-base sm:text-lg text-slate-900">
              Google Drive কানেক্ট করা নেই
            </h3>
            <p className="text-xs text-slate-500">
              আপনার সমিতির ডাটা সরাসরি গুগল ড্রাইভে ব্যাকআপ রাখতে এবং ড্রাইভের ফাইল দেখতে আপনার গুগল একাউন্টে সাইন ইন করুন।
            </p>
          </div>
          <div>
            <button
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-extrabold text-xs sm:text-sm shadow-md transition active:scale-95 cursor-pointer"
            >
              <Cloud className="w-4 h-4" />
              <span>Sign in with Google</span>
            </button>
          </div>
        </div>
      )}

      {/* MANDATORY USER CONFIRMATION DIALOG FOR DESTRUCTIVE ACTIONS (DELETION) */}
      {deleteModalFile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-rose-200 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3 text-rose-700">
              <div className="p-2 bg-rose-100 rounded-xl">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h4 className="font-black text-sm text-slate-900">ফাইল মুছে ফেলা নিশ্চিতকরণ</h4>
                <p className="text-[11px] text-slate-500">Google Drive সতর্কবার্তা</p>
              </div>
            </div>

            <p className="text-xs text-slate-700 leading-relaxed font-medium">
              আপনি কি নিশ্চিতভাবে আপনার গুগল ড্রাইভ থেকে <strong className="text-slate-900">"{deleteModalFile.name}"</strong> ফাইলটি স্থায়ীভাবে মুছে ফেলতে চান? এটি আর ফিরিয়ে আনা যাবে না।
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setDeleteModalFile(null)}
                className="px-4 py-2 border border-slate-300 rounded-xl text-xs font-bold text-slate-700 hover:bg-slate-100 transition"
              >
                বাতিল
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={loading}
                className="px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-bold shadow-sm transition active:scale-95 flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>হ্যাঁ, মুছে ফেলুন</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
