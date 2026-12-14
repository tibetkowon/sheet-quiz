import { BrowserRouter, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import { AppShell } from "./app/AppShell";
import { AstryxProviders } from "./app/AstryxProviders";
import { ErrorBoundary } from "./app/ErrorBoundary";
import StartPage from "./pages/StartPage";
import TopFolderSelectPage from "./pages/TopFolderSelectPage";
import DriveBrowsePage from "./pages/DriveBrowsePage";
import FolderTakeawaysPage from "./pages/FolderTakeawaysPage";
import RandomQuizPage from "./pages/RandomQuizPage";
import SheetTabSelectPage from "./pages/SheetTabSelectPage";
import SheetValidationPage from "./pages/SheetValidationPage";
import KeywordsPage from "./pages/KeywordsPage";
import QuizPage from "./pages/QuizPage";
import ResumeSelectPage from "./pages/ResumeSelectPage";
import SubmitConfirmPage from "./pages/SubmitConfirmPage";
import ResultsPage from "./pages/ResultsPage";
import HistoryPage from "./pages/HistoryPage";
import SettingsPage from "./pages/SettingsPage";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string;

export default function App() {
  return (
    <AuthProvider clientId={GOOGLE_CLIENT_ID}>
      <BrowserRouter>
        <AstryxProviders>
          <ErrorBoundary>
            <AppShell>
              <Routes>
                <Route path="/" element={<StartPage />} />
                <Route path="/folders/select" element={<TopFolderSelectPage />} />
                <Route path="/folders" element={<DriveBrowsePage />} />
                <Route path="/folders/:folderId" element={<DriveBrowsePage />} />
                <Route path="/folders/:folderId/takeaways" element={<FolderTakeawaysPage />} />
                <Route path="/folders/:folderId/random" element={<RandomQuizPage />} />
                <Route path="/sheets/:spreadsheetId/tabs" element={<SheetTabSelectPage />} />
                <Route path="/sheets/:spreadsheetId/validate" element={<SheetValidationPage />} />
                <Route path="/sheets/:spreadsheetId/keywords" element={<KeywordsPage />} />
                <Route path="/quiz/:attemptId" element={<QuizPage />} />
                <Route path="/quiz/:attemptId/resume" element={<ResumeSelectPage />} />
                <Route path="/quiz/:attemptId/submit" element={<SubmitConfirmPage />} />
                <Route path="/results/:attemptId" element={<ResultsPage />} />
                <Route path="/history" element={<HistoryPage />} />
                <Route path="/settings" element={<SettingsPage />} />
              </Routes>
            </AppShell>
          </ErrorBoundary>
        </AstryxProviders>
      </BrowserRouter>
    </AuthProvider>
  );
}
