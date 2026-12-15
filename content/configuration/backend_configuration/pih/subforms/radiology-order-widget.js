// Renders radiology test orders as checkboxes (see pih/scripts/global/renderOrderWidgetAsCheckboxes.js),
// adding a Routine / STAT radio choice per test that sets the order's urgency.
// Urgency can only be chosen when the order is created: for an existing order it is shown read-only.
function renderRadiologyOrderWidget(config) {
    renderOrderWidgetAsCheckboxes(config);

    var urgencyLabels = { 'ROUTINE': 'Routine', 'STAT': 'STAT' };
    var $orderSection = jq('#' + config.fieldName).find('.orderwidget-order-section');
    var $rows = $orderSection.children('div').slice(-config.concepts.length);

    config.concepts.forEach(function(concept, conceptIndex) {
        var fieldIndex = conceptIndex + 1;
        var $row = $rows.eq(conceptIndex);

        var previousOrder = null;
        config.history.forEach(function(order) {
            if (order.encounterId === config.encounterId &amp;&amp; order.concept.value === concept.conceptId) {
                previousOrder = order;
            }
        });
        var previousUrgency = (previousOrder &amp;&amp; previousOrder.urgency) ? previousOrder.urgency.value : null;

        if (config.mode === 'VIEW') {
            if (previousUrgency) {
                $row.append(' (' + (urgencyLabels[previousUrgency] || previousUrgency) + ')');
            }
            return;
        }

        var $urgencyInput = jq('#' + config.widgets.urgency + '_' + fieldIndex);
        var radioName = config.fieldName + '_urgency_choice_' + fieldIndex;
        var $radios = jq('<span class="radiology-urgency" style="margin-left: 20px;"></span>');

        ['ROUTINE', 'STAT'].forEach(function(urgency) {
            var radioId = radioName + '_' + urgency;
            var $radio = jq('<input type="radio"/>').attr({ id: radioId, name: radioName, value: urgency });
            $radio.prop('checked', urgency === (previousUrgency || 'ROUTINE'));
            if (previousOrder) {
                $radio.prop('disabled', true);
            }
            $radio.change(function() {
                $urgencyInput.val(jq(this).val());
            });
            $radios.append($radio).append(jq('<label style="display: inline; margin: 0 10px 0 3px;"></label>').attr('for', radioId).text(urgencyLabels[urgency]));
        });

        $urgencyInput.val(previousUrgency || 'ROUTINE');
        $row.append($radios);
    });
}
