import React from 'react';
import './PredictionDisplay.css';

const PredictionDisplay = ({ probabilities, predictionLabel, sensorValues, shapValues, recommendations, anomalyScore, rulHours, onViewDetails, hasShapValues }) => {
    // Generate data for the chart from probabilities object
    const chartData = probabilities
        ? Object.entries(probabilities)
            .map(([name, value]) => ({ name, value: value * 100 }))
            .sort((a, b) => b.value - a.value)
            .slice(0, 5) // Top 5 probabilities
        : [];

    const getStatusIcon = (label) => {
        if (!label || label === 'Normal') return <div className="success-icon" aria-hidden="true">✓</div>;
        if (['Fuel Injection Fault', 'Cooling System Fault', 'Air Intake Restriction', 'Turbocharger Fault'].includes(label)) {
            return <div className="warning-icon" aria-hidden="true">⚠️</div>;
        }
        return <div className="alert-icon" aria-hidden="true">⚠️</div>;
    };

    const getStatusClass = (label) => {
        if (!label) return '';
        if (label === 'Normal') return 'normal';
        if (['Fuel Injection Fault', 'Cooling System Fault', 'Air Intake Restriction', 'Turbocharger Fault'].includes(label)) {
            return 'warning';
        }
        return 'critical';
    };

    const getStatusColor = (label) => {
        if (!label || label === 'Normal') return '#4ade80';
        if (['Fuel Injection Fault', 'Cooling System Fault', 'Air Intake Restriction', 'Turbocharger Fault'].includes(label)) {
            return '#fbbf24';
        }
        return '#f87171';
    };

    const handleExportReport = async () => {
        if (!predictionLabel || !sensorValues) return;

        try {
            const response = await fetch('http://localhost:8000/report', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    fault_type: predictionLabel,
                    sensor_data: sensorValues,
                    shap_values: shapValues || null,
                    probabilities: probabilities || null,
                    recommendations: recommendations || null,
                }),
            });

            if (!response.ok) {
                throw new Error('Report generation failed');
            }

            const blob = await response.blob();
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `AIMS_Report_${new Date().toISOString().slice(0, 10)}.pdf`;
            document.body.appendChild(a);
            a.click();
            a.remove();
        } catch (error) {
            console.error('Error exporting report:', error);
            alert('Failed to export report. Please try again.');
        }
    };

    if (!predictionLabel) {
        return (
            <div className="prediction-display standby">
                <div className="standby-header">
                    <span className="standby-badge">STANDBY</span>
                </div>
                <div className="standby-visual">
                    <div className="standby-ring-container">
                        <svg viewBox="0 0 120 120" className="standby-ring">
                            <circle cx="60" cy="60" r="50" fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth="1" />
                            <circle cx="60" cy="60" r="38" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="1" />
                            <circle cx="60" cy="60" r="26" fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth="1" />
                            <circle cx="60" cy="60" r="4" fill="rgba(255,255,255,0.1)" />
                            <circle cx="60" cy="60" r="50" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="1.5" strokeDasharray="8 306" className="standby-orbit" />
                        </svg>
                    </div>
                    <div className="standby-text">
                        <span className="standby-title">DIAGNOSTIC ENGINE</span>
                        <span className="standby-subtitle">Ready to analyze</span>
                    </div>
                </div>
                <div className="standby-metrics">
                    <div className="standby-metric">
                        <span className="standby-metric-label">Fault Classes</span>
                        <span className="standby-metric-value">8</span>
                    </div>
                    <div className="standby-metric">
                        <span className="standby-metric-label">Sensors</span>
                        <span className="standby-metric-value">16</span>
                    </div>
                    <div className="standby-metric">
                        <span className="standby-metric-label">Model</span>
                        <span className="standby-metric-value">XGB</span>
                    </div>
                </div>
            </div>
        );
    }

    const confidence = probabilities ? (probabilities[predictionLabel] * 100).toFixed(1) : 0;

    return (
        <div className={`prediction-display ${getStatusClass(predictionLabel)}`}>
            <div className="status-section">
                {getStatusIcon(predictionLabel)}
                <h3 className={predictionLabel === 'Normal' ? 'success-title' : 'alert-title'}>
                    DIAGNOSTIC RESULT
                </h3>
                <div className="fault-label">
                    {predictionLabel}
                </div>
                <div className="confidence-display">
                    CONFIDENCE INTERVAL: <strong>{confidence}%</strong>
                </div>

                {rulHours !== undefined && rulHours !== null && (
                    <div className="rul-display" style={{ marginTop: '10px', padding: '10px', background: 'rgba(0,0,0,0.2)', borderRadius: '4px', borderLeft: `3px solid ${rulHours < 100 ? '#f87171' : rulHours < 500 ? '#fbbf24' : '#4ade80'}` }}>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-dim)', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '1px' }}>Est. Remaining Useful Life</div>
                        <div style={{ fontSize: '1.4rem', fontWeight: 'bold', color: 'var(--text-bright)' }}>{rulHours} <span style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>Hours</span></div>
                    </div>
                )}

                {anomalyScore !== undefined && anomalyScore !== null && (
                    <div className="anomaly-display" style={{ marginTop: '5px', padding: '10px', background: 'rgba(0,0,0,0.2)', borderRadius: '4px', borderLeft: `3px solid ${anomalyScore > 0.7 ? '#f87171' : anomalyScore > 0.4 ? '#fbbf24' : '#4ade80'}` }}>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-dim)', marginBottom: '4px', textTransform: 'uppercase', letterSpacing: '1px' }}>Unsupervised Anomaly Score</div>
                        <div style={{ fontSize: '1.2rem', fontWeight: 'bold', color: 'var(--text-bright)' }}>{(anomalyScore * 100).toFixed(1)}%</div>
                    </div>
                )}
            </div>

            <div className="chart-section">
                {chartData.map((item, index) => (
                    <div key={item.name} className="bar-label-row">
                        <div
                            className="bar-bg-fill"
                            style={{
                                width: `${item.value}%`,
                                background: `rgba(${predictionLabel === 'Normal' ? '34, 197, 94' :
                                    ['Fuel Injection Fault', 'Cooling System Fault', 'Air Intake Restriction', 'Turbocharger Fault'].includes(predictionLabel) ? '255, 183, 0' :
                                        '239, 68, 68'
                                    }, ${0.1 + (item.value / 200)})`
                            }}
                        />
                        <div className="bar-label-left">
                            <div
                                className="bar-label-color"
                                style={{
                                    background: getStatusColor(predictionLabel)
                                }}
                            />
                            <span className="bar-label-name">{item.name}</span>
                        </div>
                        <span className="bar-label-value">{item.value.toFixed(1)}%</span>
                    </div>
                ))}
            </div>

            <div className="actions-section" style={{ display: 'flex', gap: '8px', marginTop: 'var(--spacing-md)' }}>
                {hasShapValues && (
                    <button className="view-details-btn" onClick={onViewDetails} style={{ flex: 1 }}>
                        View Explainability Matrix
                    </button>
                )}
                <button
                    className="export-btn"
                    onClick={handleExportReport}
                    style={{ flex: 1 }}
                >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                        <polyline points="14 2 14 8 20 8"></polyline>
                        <line x1="16" y1="13" x2="8" y2="13"></line>
                        <line x1="16" y1="17" x2="8" y2="17"></line>
                        <polyline points="10 9 9 9 8 9"></polyline>
                    </svg>
                    EXPORT REPORT
                </button>
            </div>
        </div>
    );
};

export default PredictionDisplay;
