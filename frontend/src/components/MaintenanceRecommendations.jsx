import React, { useState, useEffect } from 'react';
import './MaintenanceRecommendations.css';

const RECOMMENDATIONS = {
    'Normal': [
        'Continue standard monitoring protocols.',
        'Log operation cycle in digital logbook.',
        'Next scheduled maintenance: 200 operational hours.'
    ],
    'Fuel Injection Fault': [
        'Inspect fuel injectors for clogging or leakage.',
        'Verify fuel pump pressure output.',
        'Check fuel filters for contamination.',
        'Run fuel system diagnostic cycle.'
    ],
    'Cooling System Fault': [
        'Check coolant levels and reservoir integrity.',
        'Inspect thermostat operation.',
        'Verify sea water pump operation.',
        'Clean heat exchanger surfaces.'
    ],
    'Turbocharger Fault': [
        'Inspect turbocharger turbine blades for damage.',
        'Check air intake filter for restrictions.',
        'Verify wastegate actuator movement.',
        'Check exhaust system for backpressure.'
    ],
    'Bearing Wear': [
        'Analyze lube oil sample for metal particles.',
        'Check crankshaft deflection.',
        'Inspect main bearings and connecting rod bearings.',
        'Verify oil delivery pressure to bearings.'
    ],
    'Lubrication Oil Degradation': [
        'Immediate oil sample analysis recommended.',
        'Check oil filter pressure differential.',
        'Verify oil cooler performance.',
        'Schedule oil change if TBN is low.'
    ],
    'Air Intake Restriction': [
        'Inspect air intake filters.',
        'Check turbocharger compressor wheel.',
        'Verify charge air cooler cleanliness.',
        'Inspect intake manifold for obstructions.'
    ],
    'Vibration Anomaly': [
        'Check engine mounting bolts torque.',
        'Inspect coupling alignment.',
        'Verify firing balance across cylinders.',
        'Check damper condition.'
    ]
};

const MaintenanceRecommendations = ({ predictionLabel, sensorData, shapValues, onRecommendationsReceived, onCreateWorkOrder }) => {
    const [dynamicRecommendations, setDynamicRecommendations] = useState([]);
    const [loading, setLoading] = useState(false);
    const [isGemini, setIsGemini] = useState(false);
    const [geminiRequested, setGeminiRequested] = useState(false);

    // Reset Gemini state when the prediction changes
    useEffect(() => {
        setDynamicRecommendations([]);
        setIsGemini(false);
        setGeminiRequested(false);
    }, [predictionLabel]);

    // Only call Gemini when the user explicitly requests it
    useEffect(() => {
        if (!geminiRequested || !predictionLabel || predictionLabel === 'Normal' || !sensorData) {
            return;
        }

        const fetchRecommendations = async () => {
            setLoading(true);
            try {
                const response = await fetch('http://localhost:8000/recommend', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        fault_type: predictionLabel,
                        sensor_data: sensorData,
                        shap_values: shapValues
                    })
                });

                if (!response.ok) {
                    throw new Error('Failed to fetch recommendations');
                }

                const data = await response.json();
                const text = data.recommendations;

                // Parse the response into a list
                const items = text.split('\n')
                    .map(line => line.replace(/^[\*\-•]\s*/, '').replace(/^\d+[\.\)]\s*/, '').trim())
                    .filter(line => line.length > 0);

                if (items.length > 0) {
                    setDynamicRecommendations(items);
                    setIsGemini(true);
                    // Pass the raw Gemini text up for report inclusion
                    if (onRecommendationsReceived) {
                        onRecommendationsReceived(text);
                    }
                }
            } catch (err) {
                console.warn("Gemini recommendation failed, using fallback:", err);
                setIsGemini(false);
            } finally {
                setLoading(false);
            }
        };

        fetchRecommendations();
    }, [geminiRequested, predictionLabel, sensorData, shapValues]);

    if (!predictionLabel) {
        return (
            <div className="maintenance-recommendations standby-mode">
                <div className="recommendations-header">
                    <div className="recommendation-icon" aria-hidden="true">📋</div>
                    <div>
                        <h3>Maintenance Protocols</h3>
                    </div>
                </div>
                <div className="recommendations-standby">
                    <div className="standby-checklist">
                        {[
                            { label: 'Fault Detection', status: 'ready' },
                            { label: 'SHAP Analysis', status: 'ready' },
                            { label: 'Risk Assessment', status: 'ready' },
                            { label: 'Action Plan Generation', status: 'ready' },
                            { label: 'Gemini AI Enhancement', status: 'optional' },
                        ].map((item, i) => (
                            <div key={i} className={`standby-check-item ${item.status}`}>
                                <span className="standby-check-icon">{item.status === 'ready' ? '○' : '◇'}</span>
                                <span className="standby-check-label">{item.label}</span>
                                <span className="standby-check-status">{item.status}</span>
                            </div>
                        ))}
                    </div>
                    <div className="standby-note">
                        <span>Run analysis to activate maintenance protocols</span>
                    </div>
                </div>
            </div>
        );
    }

    // Use dynamic if successful, otherwise fallback to hardcoded
    const recommendations = isGemini ? dynamicRecommendations : (RECOMMENDATIONS[predictionLabel] || []);
    const isCritical = predictionLabel !== 'Normal';

    // Determine priority class
    const getPriorityClass = () => {
        if (predictionLabel === 'Normal') return 'priority-low';
        if (predictionLabel.includes('Critical') || predictionLabel.includes('Bearing')) return 'priority-critical';
        return 'priority-medium';
    };

    return (
        <div className={`maintenance-recommendations ${getPriorityClass()}`}>
            <div className="recommendations-header">
                <div className="recommendation-icon" aria-hidden="true">
                    {isCritical ? '🛠️' : '✅'}
                </div>
                <div>
                    <h3>Start Maintenance Protocols</h3>
                    {isGemini && <span className="source-badge">Start Gemini Protocol</span>}
                </div>
            </div>

            <div className="recommendations-content">
                <h4>
                    {loading ? 'Analyzing with Gemini...' : 'Recommended Actions:'}
                </h4>

                {loading && !isGemini ? (
                    <div className="loading-indicator">
                        <div className="spinner"></div>
                        <span className="loading-text">Generating specific advice...</span>
                    </div>
                ) : (
                    recommendations.length > 0 ? (
                        <ul className="action-list">
                            {recommendations.map((action, index) => {
                                // Convert **bold** markdown to <strong> tags
                                const parts = action.split(/\*\*(.+?)\*\*/g);
                                return (
                                    <li key={index} className="action-item">
                                        <span className="action-bullet" aria-hidden="true">&gt;&gt;</span>
                                        <span className="action-text">
                                            {parts.map((part, i) =>
                                                i % 2 === 1 ? <strong key={i}>{part}</strong> : part
                                            )}
                                        </span>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : (
                        <div className="no-recommendations">
                            No specific protocols defined for this state.
                        </div>
                    )
                )}


                <div style={{ display: 'flex', gap: '10px', marginTop: '15px' }}>
                    {isCritical && !isGemini && !loading && (
                        <button
                            className="gemini-enhance-btn"
                            onClick={() => setGeminiRequested(true)}
                            aria-label="Get AI-enhanced recommendations from Gemini"
                            style={{ flex: 1 }}
                        >
                            <span className="gemini-icon" aria-hidden="true">✦</span>
                            Enhance with Gemini AI
                        </button>
                    )}

                    {recommendations.length > 0 && isCritical && !loading && (
                        <button
                            className="create-wo-btn"
                            onClick={() => onCreateWorkOrder(predictionLabel, recommendations.join('\n'))}
                            style={{
                                flex: 1,
                                background: 'transparent',
                                border: '1px solid var(--accent, #4ade80)',
                                color: 'var(--accent, #4ade80)',
                                padding: '10px 15px',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                fontWeight: 'bold',
                                transition: 'all 0.2s',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: '8px'
                            }}
                            onMouseOver={(e) => {
                                e.currentTarget.style.background = 'rgba(74, 222, 128, 0.1)';
                            }}
                            onMouseOut={(e) => {
                                e.currentTarget.style.background = 'transparent';
                            }}
                        >
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                                <polyline points="14 2 14 8 20 8"></polyline>
                                <line x1="16" y1="13" x2="8" y2="13"></line>
                                <line x1="16" y1="17" x2="8" y2="17"></line>
                                <polyline points="10 9 9 9 8 9"></polyline>
                            </svg>
                            Create Work Order
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};

export default MaintenanceRecommendations;
