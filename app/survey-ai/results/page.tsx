'use client';

import { Navbar } from '@/components/navbar';
import { ResultsContent } from './results-content';

export default function SurveyAiResultsPage() {
    return (
        <Navbar isHome={false} title="ผลสำรวจการใช้ AI ในงาน">
            <ResultsContent />
        </Navbar>
    );
}
