import React, { useState } from 'react';
import axios from 'axios';
import './WorkOrderModal.css';

const WorkOrderModal = ({ isOpen, onClose, faultType, description }) => {
    const [priority, setPriority] = useState('HIGH');
    const [assignedTo, setAssignedTo] = useState('Engineering Team');
    const [loading, setLoading] = useState(false);
    const [successMsg, setSuccessMsg] = useState('');
    const [errorMsg, setErrorMsg] = useState('');

    if (!isOpen) return null;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setErrorMsg('');
        setSuccessMsg('');

        try {
            const response = await axios.post('http://localhost:8000/work-order', {
                fault_type: faultType,
                description: description || 'No detailed description provided.',
                priority,
                assigned_to: assignedTo
            });
            setSuccessMsg(`Success! Ticket created: ${response.data.ticket_id}`);
            setTimeout(() => {
                onClose();
                setSuccessMsg('');
            }, 2000);
        } catch (err) {
            setErrorMsg('Failed to create work order.');
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="modal-overlay">
            <div className="modal-content wo-modal">
                <button className="modal-close" onClick={onClose}>×</button>
                <h2>Generate Work Order</h2>
                {successMsg ? (
                    <div className="wo-success">{successMsg}</div>
                ) : (
                    <form onSubmit={handleSubmit} className="wo-form">
                        <div className="form-group">
                            <label>Fault Type</label>
                            <input type="text" value={faultType} readOnly className="static-input" />
                        </div>
                        <div className="form-group">
                            <label>Description / Actions Required</label>
                            <textarea value={description} readOnly className="static-input" rows="4" />
                        </div>
                        <div className="form-group">
                            <label>Priority</label>
                            <select value={priority} onChange={e => setPriority(e.target.value)}>
                                <option value="LOW">Low</option>
                                <option value="MEDIUM">Medium</option>
                                <option value="HIGH">High</option>
                                <option value="CRITICAL">Critical</option>
                            </select>
                        </div>
                        <div className="form-group">
                            <label>Assigned To</label>
                            <input type="text" value={assignedTo} onChange={e => setAssignedTo(e.target.value)} />
                        </div>
                        {errorMsg && <div className="wo-error">{errorMsg}</div>}
                        <div className="form-actions">
                            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
                            <button type="submit" className="btn-primary" disabled={loading}>
                                {loading ? 'Submitting...' : 'Submit to CMMS'}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    );
};

export default WorkOrderModal;
