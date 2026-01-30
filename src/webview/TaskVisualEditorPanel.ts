import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

export class TaskVisualEditorPanel {
    private static readonly WORKSPACE_FOLDER_VAR = '${workspaceFolder}';
 
        public static currentPanel: TaskVisualEditorPanel | undefined;
        private readonly _panel: vscode.WebviewPanel;
        private readonly _extensionUri: vscode.Uri;
        private _disposables: vscode.Disposable[] = [];
        private _currentTask: any = {};
    
        public static createOrShow(extensionUri: vscode.Uri, taskData?: any) {
            const column = vscode.window.activeTextEditor
                ? vscode.window.activeTextEditor.viewColumn
                : undefined;
    
            if (TaskVisualEditorPanel.currentPanel) {
                TaskVisualEditorPanel.currentPanel._panel.reveal(column);
                if (taskData) {
                    TaskVisualEditorPanel.currentPanel._currentTask = taskData;
                    TaskVisualEditorPanel.currentPanel._update();
                }
                return;
            }
    
            const panel = vscode.window.createWebviewPanel(
                'taskVisualEditor',
                taskData ? `Edit: ${taskData.label}` : 'Create New Task',
                column || vscode.ViewColumn.One,
                {
                    enableScripts: true,
                    localResourceRoots: [
                        vscode.Uri.joinPath(extensionUri, 'media')
                    ]
                }
            );
    
            TaskVisualEditorPanel.currentPanel = new TaskVisualEditorPanel(panel, extensionUri, taskData);
        }
    
        private constructor(panel: vscode.WebviewPanel, extensionUri: vscode.Uri, taskData?: any) {
            this._panel = panel;
            this._extensionUri = extensionUri;
            this._currentTask = taskData || this._getDefaultTask();
    
            this._update();
            this._panel.onDidDispose(() => this.dispose(), null, this._disposables);
    
            this._panel.webview.onDidReceiveMessage(
                async (data) => {
                    switch (data.type) {
                        case 'fieldChange':
                            this._handleFieldChange(data.field, data.value);
                            break;
                        case 'saveTask':
                            await this._saveTask(data.task);
                            break;
                        case 'cancel':
                            this.dispose();
                            break;
                        case 'validate':
                            this._validateTask(data.task);
                            break;
                    }
                },
                null,
                this._disposables
            );
        }
    
        private _getDefaultTask() {
            return {
                label: '',
                type: 'shell',
                command: '',
                args: [],
                group: 'none',
                presentation: {
                    echo: true,
                    reveal: 'always',
                    focus: false,
                    panel: 'shared'
                },
                options: {
                    cwd: '${workspaceFolder}'
                },
                problemMatcher: [],
                dependsOn: []
            };
        }
    
        private _handleFieldChange(field: string, value: any) {
            // Actualizar el objeto de tarea en tiempo real
            const fieldPath = field.split('.');
            let current = this._currentTask;
            
            for (let i = 0; i < fieldPath.length - 1; i++) {
                if (!current[fieldPath[i]]) {
                    current[fieldPath[i]] = {};
                }
                current = current[fieldPath[i]];
            }
            
            current[fieldPath[fieldPath.length - 1]] = value;
            
            // Enviar actualización al webview
            this._panel.webview.postMessage({
                type: 'taskUpdated',
                task: this._currentTask,
                jsonPreview: this._generateJsonPreview()
            });
        }
    
        private _generateJsonPreview(): string {
            const cleanTask = this._cleanTaskObject(this._currentTask);
            return JSON.stringify(cleanTask, null, 2);
        }
    
        private _cleanTaskObject(task: any): any {
            const cleaned: any = {};
            
            // Campos básicos
            if (task.label) cleaned.label = task.label;
            if (task.type) cleaned.type = task.type;
            if (task.command) cleaned.command = task.command;
            if (task.args && task.args.length > 0) cleaned.args = task.args;
            if (task.group && task.group !== 'none') cleaned.group = task.group;
            
            // Presentation
            if (task.presentation) {
                cleaned.presentation = {};
                if (task.presentation.echo !== undefined) cleaned.presentation.echo = task.presentation.echo;
                if (task.presentation.reveal) cleaned.presentation.reveal = task.presentation.reveal;
                if (task.presentation.focus !== undefined) cleaned.presentation.focus = task.presentation.focus;
                if (task.presentation.panel) cleaned.presentation.panel = task.presentation.panel;
            }
            
            // Options
            if (task.options && task.options.cwd) {
                cleaned.options = { cwd: task.options.cwd };
            }
            
            // Problem Matcher
            if (task.problemMatcher && task.problemMatcher.length > 0) {
                cleaned.problemMatcher = task.problemMatcher;
            }
            
            // DependsOn
            if (task.dependsOn && task.dependsOn.length > 0) {
                cleaned.dependsOn = task.dependsOn;
            }
            
            return cleaned;
        }
    
        private _validateTask(task: any) {
            const errors: string[] = [];
            
            if (!task.label || task.label.trim() === '') {
                errors.push('Task label is required');
            }
            
            if (!task.command || task.command.trim() === '') {
                errors.push('Command is required');
            }
            
            // Enviar validación al webview
            this._panel.webview.postMessage({
                type: 'validationResult',
                isValid: errors.length === 0,
                errors: errors
            });
        }
    
        private async _saveTask(taskData: any) {
            try {
                this._validateTask(taskData);
                
                const workspaceFolders = vscode.workspace.workspaceFolders;
                if (!workspaceFolders) {
                    vscode.window.showErrorMessage('No workspace folder open');
                    return;
                }
    
                const vscodeDirUri = vscode.Uri.joinPath(workspaceFolders[0].uri, '.vscode');
                try {
                    await vscode.workspace.fs.stat(vscodeDirUri);
                } catch {
                    await vscode.workspace.fs.createDirectory(vscodeDirUri);
                }
    
                const tasksJsonUri = vscode.Uri.joinPath(vscodeDirUri, 'tasks.json');
                
                let tasksJson = { version: "2.0.0", tasks: [] as any[] };
                
                try {
                    const content = await vscode.workspace.fs.readFile(tasksJsonUri);
                    tasksJson = JSON.parse(content.toString());
                } catch (error) {
                    // Archivo no existe, usar default
                }
    
                const cleanTask = this._cleanTaskObject(taskData);
    
                // Verificar si estamos editando
                const existingTaskIndex = tasksJson.tasks.findIndex((t: any) => t.label === this._currentTask.originalLabel);
                if (existingTaskIndex !== -1) {
                    tasksJson.tasks[existingTaskIndex] = cleanTask;
                } else {
                    tasksJson.tasks.push(cleanTask);
                }
    
                await vscode.workspace.fs.writeFile(
                    tasksJsonUri, 
                    Buffer.from(JSON.stringify(tasksJson, null, 4))
                );
                
                vscode.window.showInformationMessage(
                    `Task "${taskData.label}" ${existingTaskIndex !== -1 ? 'updated' : 'created'} successfully!`
                );
                
                this.dispose();
                
            } catch (error: any) {
                vscode.window.showErrorMessage(`Error saving task: ${error.message}`);
            }
        }
    
        private _update() {
            this._panel.webview.html = this._getHtmlForWebview();
        }
    
        private _getHtmlForWebview(): string {
            const webview = this._panel.webview;
            
            // URI para recursos
            const styleResetUri = webview.asWebviewUri(
                vscode.Uri.joinPath(this._extensionUri, 'media', 'reset.css')
            );
            const styleVSCodeUri = webview.asWebviewUri(
                vscode.Uri.joinPath(this._extensionUri, 'media', 'vscode.css')
            );
    
            const nonce = getNonce();
    
            return `<!DOCTYPE html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource}; script-src 'nonce-${nonce}';">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <link href="${styleResetUri}" rel="stylesheet">
                <link href="${styleVSCodeUri}" rel="stylesheet">
                <title>Task Visual Editor</title>
                <style>
                    :root {
                        --success-color: #4CAF50;
                        --error-color: #f44336;
                        --warning-color: #ff9800;
                    }
    
                    body {
                        padding: 20px;
                        max-width: 1000px;
                        margin: 0 auto;
                    }
    
                    .form-container {
                        display: grid;
                        grid-template-columns: 1fr 1fr;
                        gap: 20px;
                        margin-bottom: 20px;
                    }
    
                    .section {
                        background: var(--vscode-panel-background);
                        border: 1px solid var(--vscode-panel-border);
                        border-radius: 6px;
                        padding: 15px;
                        margin-bottom: 15px;
                    }
    
                    .section-title {
                        font-size: 16px;
                        font-weight: bold;
                        margin-bottom: 15px;
                        color: var(--vscode-titleBar-activeForeground);
                        display: flex;
                        align-items: center;
                        gap: 8px;
                    }
    
                    .form-group {
                        margin-bottom: 15px;
                    }
    
                    label {
                        display: block;
                        margin-bottom: 5px;
                        font-weight: 600;
                        color: var(--vscode-foreground);
                    }
    
                    .form-row {
                        display: flex;
                        gap: 15px;
                    }
    
                    .form-row .form-group {
                        flex: 1;
                    }
    
                    input, select, textarea {
                        width: 100%;
                        padding: 8px 12px;
                        border: 1px solid var(--vscode-input-border);
                        background: var(--vscode-input-background);
                        color: var(--vscode-input-foreground);
                        border-radius: 4px;
                        font-family: var(--vscode-font-family);
                        transition: all 0.2s ease;
                    }
    
                    input:focus, select:focus, textarea:focus {
                        border-color: var(--vscode-focusBorder);
                        outline: none;
                        box-shadow: 0 0 0 2px var(--vscode-focusBorder)40;
                    }
    
                    .checkbox-group {
                        display: flex;
                        align-items: center;
                        gap: 8px;
                        margin: 10px 0;
                    }
    
                    .checkbox-group input[type="checkbox"] {
                        width: auto;
                    }
    
                    .preview-section {
                        grid-column: 1 / -1;
                    }
    
                    .json-preview {
                        background: var(--vscode-textCodeBlock-background);
                        border: 1px solid var(--vscode-input-border);
                        border-radius: 4px;
                        padding: 15px;
                        font-family: 'Courier New', monospace;
                        font-size: 12px;
                        white-space: pre-wrap;
                        max-height: 300px;
                        overflow-y: auto;
                        transition: all 0.3s ease;
                    }
    
                    .json-preview.valid {
                        border-color: var(--success-color);
                    }
    
                    .json-preview.invalid {
                        border-color: var(--error-color);
                    }
    
                    .validation-panel {
                        padding: 10px 15px;
                        border-radius: 4px;
                        margin-bottom: 15px;
                        display: none;
                    }
    
                    .validation-panel.valid {
                        background: color-mix(in srgb, var(--success-color) 20%, transparent);
                        border: 1px solid var(--success-color);
                        display: block;
                    }
    
                    .validation-panel.invalid {
                        background: color-mix(in srgb, var(--error-color) 20%, transparent);
                        border: 1px solid var(--error-color);
                        display: block;
                    }
    
                    .validation-messages {
                        margin: 0;
                        padding-left: 20px;
                    }
    
                    .button-group {
                        display: flex;
                        gap: 10px;
                        justify-content: flex-end;
                        margin-top: 20px;
                        padding-top: 20px;
                        border-top: 1px solid var(--vscode-panel-border);
                    }
    
                    button {
                        padding: 10px 20px;
                        border: none;
                        border-radius: 4px;
                        cursor: pointer;
                        font-family: var(--vscode-font-family);
                        font-weight: 600;
                        transition: all 0.2s ease;
                    }
    
                    .btn-primary {
                        background: var(--vscode-button-background);
                        color: var(--vscode-button-foreground);
                    }
    
                    .btn-primary:hover:not(:disabled) {
                        background: var(--vscode-button-hoverBackground);
                    }
    
                    .btn-primary:disabled {
                        opacity: 0.6;
                        cursor: not-allowed;
                    }
    
                    .btn-secondary {
                        background: var(--vscode-button-secondaryBackground);
                        color: var(--vscode-button-secondaryForeground);
                    }
    
                    .btn-secondary:hover {
                        background: var(--vscode-button-secondaryHoverBackground);
                    }
    
                    .field-feedback {
                        font-size: 11px;
                        margin-top: 4px;
                        min-height: 16px;
                    }
    
                    .field-feedback.valid {
                        color: var(--success-color);
                    }
    
                    .field-feedback.invalid {
                        color: var(--error-color);
                    }
    
                    .required::after {
                        content: " *";
                        color: var(--error-color);
                    }
    
                    @media (max-width: 768px) {
                        .form-container {
                            grid-template-columns: 1fr;
                        }
                    }
                </style>
            </head>
            <body>
                <div id="app">
                    <h1>🎯 ${this._currentTask.originalLabel ? 'Edit Task' : 'Create New Task'}</h1>
                    
                    <div class="validation-panel" id="validationPanel">
                        <div id="validationMessage"></div>
                        <ul class="validation-messages" id="validationErrors"></ul>
                    </div>
    
                    <div class="form-container">
                        <!-- Sección Básica -->
                        <div class="section">
                            <div class="section-title">📋 Basic Configuration</div>
                            
                            <div class="form-group">
                                <label for="label" class="required">Task Label</label>
                                <input type="text" id="label" value="${this._currentTask.label}" 
                                       placeholder="e.g., Build Project" 
                                       oninput="onFieldChange('label', this.value)">
                                <div class="field-feedback" id="labelFeedback"></div>
                            </div>
    
                            <div class="form-row">
                                <div class="form-group">
                                    <label for="type" class="required">Type</label>
                                    <select id="type" onchange="onFieldChange('type', this.value)">
                                        <option value="shell" ${this._currentTask.type === 'shell' ? 'selected' : ''}>Shell</option>
                                        <option value="process" ${this._currentTask.type === 'process' ? 'selected' : ''}>Process</option>
                                        <option value="npm" ${this._currentTask.type === 'npm' ? 'selected' : ''}>NPM</option>
                                    </select>
                                </div>
                                <div class="form-group">
                                    <label for="group">Group</label>
                                    <select id="group" onchange="onFieldChange('group', this.value)">
                                        <option value="none">None</option>
                                        <option value="build" ${this._currentTask.group === 'build' ? 'selected' : ''}>Build</option>
                                        <option value="test" ${this._currentTask.group === 'test' ? 'selected' : ''}>Test</option>
                                        <option value="clean" ${this._currentTask.group === 'clean' ? 'selected' : ''}>Clean</option>
                                    </select>
                                </div>
                            </div>
    
                            <div class="form-group">
                                <label for="command" class="required">Command</label>
                                <input type="text" id="command" value="${this._currentTask.command}" 
                                       placeholder="e.g., npm run build, echo 'Hello World'" 
                                       oninput="onFieldChange('command', this.value)">
                                <div class="field-feedback" id="commandFeedback"></div>
                            </div>
    
                            <div class="form-group">
                                <label for="args">Arguments (one per line)</label>
                                <textarea id="args" rows="3" placeholder="arg1\narg2\narg3"
                                          oninput="onFieldChange('args', this.value.split('\\n').filter(arg => arg.trim()))">${(this._currentTask.args || []).join('\n')}</textarea>
                            </div>
                        </div>
    
                        <!-- Sección Presentación -->
                        <div class="section">
                            <div class="section-title">⚙️ Presentation Options</div>
                            
                            <div class="form-row">
                                <div class="form-group">
                                    <label for="reveal">Reveal Terminal</label>
                                    <select id="reveal" onchange="onFieldChange('presentation.reveal', this.value)">
                                        <option value="always" ${this._currentTask.presentation?.reveal === 'always' ? 'selected' : ''}>Always</option>
                                        <option value="never" ${this._currentTask.presentation?.reveal === 'never' ? 'selected' : ''}>Never</option>
                                        <option value="silent" ${this._currentTask.presentation?.reveal === 'silent' ? 'selected' : ''}>Silent</option>
                                    </select>
                                </div>
                                <div class="form-group">
                                    <label for="panel">Panel</label>
                                    <select id="panel" onchange="onFieldChange('presentation.panel', this.value)">
                                        <option value="shared" ${this._currentTask.presentation?.panel === 'shared' ? 'selected' : ''}>Shared</option>
                                        <option value="dedicated" ${this._currentTask.presentation?.panel === 'dedicated' ? 'selected' : ''}>Dedicated</option>
                                        <option value="new" ${this._currentTask.presentation?.panel === 'new' ? 'selected' : ''}>New</option>
                                    </select>
                                </div>
                            </div>
    
                            <div class="checkbox-group">
                                <input type="checkbox" id="echo" ${this._currentTask.presentation?.echo ? 'checked' : ''}
                                       onchange="onFieldChange('presentation.echo', this.checked)">
                                <label for="echo">Echo Command</label>
                            </div>
                            
                            <div class="checkbox-group">
                                <input type="checkbox" id="focus" ${this._currentTask.presentation?.focus ? 'checked' : ''}
                                       onchange="onFieldChange('presentation.focus', this.checked)">
                                <label for="focus">Focus Terminal</label>
                            </div>
                        </div>
    
                        <!-- Sección Avanzada -->
                        <div class="section">
                            <div class="section-title">🔧 Advanced Options</div>
                            
                            <div class="form-group">
                                <label for="cwd">Working Directory</label>
                                <input type="text" id="cwd" value="${this._currentTask.options?.cwd || '${workspaceFolder}'}" 
                                       placeholder="${TaskVisualEditorPanel.WORKSPACE_FOLDER_VAR}"
                                       oninput="onFieldChange('options.cwd', this.value)">
                            </div>
    
                            <div class="form-group">
                                <label for="problemMatcher">Problem Matchers (comma separated)</label>
                                <input type="text" id="problemMatcher" value="${(this._currentTask.problemMatcher || []).join(', ')}" 
                                       placeholder="e.g., $tsc, $eslint"
                                       oninput="onFieldChange('problemMatcher', this.value.split(',').map(p => p.trim()).filter(p => p))">
                            </div>
                        </div>
    
                        <!-- Preview en Tiempo Real -->
                        <div class="section preview-section">
                            <div class="section-title">👁️ Live JSON Preview</div>
                            <div class="json-preview" id="jsonPreview">${this._generateJsonPreview()}</div>
                        </div>
                    </div>
    
                    <div class="button-group">
                        <button class="btn-secondary" onclick="cancel()">Cancel</button>
                        <button class="btn-primary" id="saveBtn" onclick="saveTask()">Save Task</button>
                    </div>
                </div>
    
                <script nonce="${nonce}">
                    const vscode = acquireVsCodeApi();
                    let currentTask = ${JSON.stringify(this._currentTask)};
                    let isValid = false;
    
                    function onFieldChange(field, value) {
                        vscode.postMessage({
                            type: 'fieldChange',
                            field: field,
                            value: value
                        });
    
                        // Validación local inmediata
                        validateField(field, value);
                    }
    
                    function validateField(field, value) {
                        const feedback = document.getElementById(field + 'Feedback');
                        if (!feedback) return;
    
                        switch (field) {
                            case 'label':
                                if (!value || value.trim() === '') {
                                    feedback.textContent = 'Task label is required';
                                    feedback.className = 'field-feedback invalid';
                                } else {
                                    feedback.textContent = '✓ Valid label';
                                    feedback.className = 'field-feedback valid';
                                }
                                break;
                            case 'command':
                                if (!value || value.trim() === '') {
                                    feedback.textContent = 'Command is required';
                                    feedback.className = 'field-feedback invalid';
                                } else {
                                    feedback.textContent = '✓ Valid command';
                                    feedback.className = 'field-feedback valid';
                                }
                                break;
                        }
    
                        updateSaveButton();
                    }
    
                    function updateSaveButton() {
                        const saveBtn = document.getElementById('saveBtn');
                        const label = document.getElementById('label').value;
                        const command = document.getElementById('command').value;
                        
                        isValid = label && label.trim() !== '' && command && command.trim() !== '';
                        saveBtn.disabled = !isValid;
                    }
    
                    function saveTask() {
                        if (!isValid) {
                            showValidation(false, ['Please fix validation errors before saving']);
                            return;
                        }
    
                        vscode.postMessage({
                            type: 'saveTask',
                            task: currentTask
                        });
                    }
    
                    function cancel() {
                        vscode.postMessage({
                            type: 'cancel'
                        });
                    }
    
                    function showValidation(isValid, errors = []) {
                        const panel = document.getElementById('validationPanel');
                        const message = document.getElementById('validationMessage');
                        const errorsList = document.getElementById('validationErrors');
                        const jsonPreview = document.getElementById('jsonPreview');
    
                        panel.className = isValid ? 'validation-panel valid' : 'validation-panel invalid';
                        jsonPreview.className = isValid ? 'json-preview valid' : 'json-preview invalid';
    
                        if (isValid) {
                            message.textContent = '✓ Task configuration is valid';
                            errorsList.innerHTML = '';
                        } else {
                            message.textContent = 'Please fix the following issues:';
                            errorsList.innerHTML = errors.map(error => \`<li>\${error}</li>\`).join('');
                        }
                    }
    
                    // Escuchar mensajes desde la extensión
                    window.addEventListener('message', event => {
                        const message = event.data;
                        switch (message.type) {
                            case 'taskUpdated':
                                currentTask = message.task;
                                document.getElementById('jsonPreview').textContent = message.jsonPreview;
                                break;
                            case 'validationResult':
                                showValidation(message.isValid, message.errors);
                                break;
                        }
                    });
    
                    // Validación inicial
                    validateField('label', currentTask.label);
                    validateField('command', currentTask.command);
                    updateSaveButton();
                </script>
            </body>
            </html>`;
        }
    
        public dispose() {
            TaskVisualEditorPanel.currentPanel = undefined;
            this._panel.dispose();
            while (this._disposables.length) {
                const x = this._disposables.pop();
                if (x) {
                    x.dispose();
                }
            }
        }
    }
    
    function getNonce() {
        let text = '';
        const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
        for (let i = 0; i < 32; i++) {
            text += possible.charAt(Math.floor(Math.random() * possible.length));
        }
        return text;
    }