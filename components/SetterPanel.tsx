'use client';
/** 출제자용 대회 개최 칸 + 결과 안내. 결과 글을 공유해야 해서 한 덩어리로 둔다. */
import { useState } from 'react';
import ContestForm from '@/components/ContestForm';
import Result from '@/components/Result';

export default function SetterPanel() {
  const [result, setResult] = useState('');
  return (
    <div className="card">
      <h3>대회 개최</h3>
      <ContestForm onResult={setResult} />
      <Result text={result} />
    </div>
  );
}
