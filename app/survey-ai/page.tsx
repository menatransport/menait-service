'use client';

import { Navbar } from '@/components/navbar';
import { SurveyAiForm } from './survey-ai-form';

export default function SurveyAiPage() {
    return (
        <Navbar isHome={false} title="แบบสำรวจการใช้ AI ในงาน">
            <SurveyAiForm />
        </Navbar>
    );
}
