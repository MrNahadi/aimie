import React, { useState } from 'react';
import SensorInputForm from './components/SensorInputForm';
import PredictionDisplay from './components/PredictionDisplay';
import SystemHealthRadar from './components/SystemHealthRadar';
import MaintenanceRecommendations from './components/MaintenanceRecommendations';
import GlossarySidePanel from './components/GlossarySidePanel';
import ExplainabilityModal from './components/ExplainabilityModal';
import WorkOrderModal from './components/WorkOrderModal';
import './App.css';

function App() {
    const [predictionLabel, setPredictionLabel] = useState(null);
    const [probabilities, setProbabilities] = useState(null);
    const [shapValues, setShapValues] = useState(null);
    const [sensorValues, setSensorValues] = useState(null);
    const [recommendations, setRecommendations] = useState(null);
    const [anomalyScore, setAnomalyScore] = useState(null);
    const [rulHours, setRulHours] = useState(null);
    const [error, setError] = useState(null);
    const [isGlossaryOpen, setIsGlossaryOpen] = useState(false);
    const [isExplainabilityOpen, setIsExplainabilityOpen] = useState(false);
    const [isWorkOrderOpen, setIsWorkOrderOpen] = useState(false);
    const [workOrderData, setWorkOrderData] = useState({ faultType: '', description: '' });

    const handlePredictionReceived = (predictionData, inputSensorValues) => {
        try {
            setPredictionLabel(predictionData.prediction_label);
            setProbabilities(predictionData.probabilities);
            setShapValues(predictionData.shap_values);
            setAnomalyScore(predictionData.anomaly_score);
            setRulHours(predictionData.rul_hours);
            setSensorValues(inputSensorValues);
            setRecommendations(null); // Reset recommendations on new prediction
            setError(null);
        } catch (err) {
            setError('Failed to process prediction response');
            console.error('Error processing prediction:', err);
        }
    };

    return (
        <div className="app">
            <header className="app-header">
                <div className="header-brand">
                    <div className="header-logo-container">
                        <img
                            src="/mahoraga-logo-orange.svg"
                            alt="AIMS Logo"
                            className="header-logo"
                        />
                    </div>
                    <div className="header-title-block">
                        <div className="header-title">
                            AIMS <span>{'//'}</span> CMD
                        </div>
                        <div className="header-subtitle">Marine Engineering AI v2.0</div>
                    </div>
                </div>

                <div className="header-controls">
                    <div className="status-indicator">
                        <span className="status-dot"></span>
                        <span>SYSTEM ONLINE</span>
                    </div>
                    <button
                        className="data-bank-btn"
                        onClick={() => setIsGlossaryOpen(true)}
                        aria-label="Open Data Bank"
                    >
                        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                            <polyline points="14 2 14 8 20 8"></polyline>
                            <line x1="16" y1="13" x2="8" y2="13"></line>
                            <line x1="16" y1="17" x2="8" y2="17"></line>
                            <polyline points="10 9 9 9 8 9"></polyline>
                        </svg>
                        DATA BANK
                    </button>
                </div>
            </header>

            {error && (
                <div className="app-error">
                    <span className="error-icon">⚠️</span>
                    <span>{error}</span>
                </div>
            )}

            <div className="app-container">
                <div className="app-left">
                    <SensorInputForm onPredictionReceived={handlePredictionReceived} />
                </div>

                <div className="app-right">
                    <div className="dashboard-row">
                        <SystemHealthRadar sensorValues={sensorValues} />
                        <PredictionDisplay
                            probabilities={probabilities}
                            predictionLabel={predictionLabel}
                            sensorValues={sensorValues}
                            shapValues={shapValues}
                            recommendations={recommendations}
                            anomalyScore={anomalyScore}
                            rulHours={rulHours}
                            onViewDetails={() => setIsExplainabilityOpen(true)}
                            hasShapValues={!!shapValues}
                        />
                    </div>
                    <MaintenanceRecommendations
                        predictionLabel={predictionLabel}
                        sensorData={sensorValues}
                        shapValues={shapValues}
                        onRecommendationsReceived={setRecommendations}
                        onCreateWorkOrder={(faultType, desc) => {
                            setWorkOrderData({ faultType, description: desc });
                            setIsWorkOrderOpen(true);
                        }}
                    />
                </div>
            </div>

            <GlossarySidePanel
                isOpen={isGlossaryOpen}
                onClose={() => setIsGlossaryOpen(false)}
            />

            <ExplainabilityModal
                isOpen={isExplainabilityOpen}
                onClose={() => setIsExplainabilityOpen(false)}
                shapValues={shapValues}
            />

            <WorkOrderModal
                isOpen={isWorkOrderOpen}
                onClose={() => setIsWorkOrderOpen(false)}
                faultType={workOrderData.faultType}
                description={workOrderData.description}
            />
        </div>
    );
}

export default App;
