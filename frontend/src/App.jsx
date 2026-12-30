import { Routes, Route } from 'react-router-dom'
import Header from './components/Header'
import RecorderPage from './pages/RecorderPage'
import ViewerPage from './pages/ViewerPage'

export default function App() {
    return <>
        <Header />
        <Routes>
            <Route path="/" element={<RecorderPage />} />
            <Route path="/view/:id" element={<ViewerPage />} />
        </Routes>
    </>
}
