package com.xuejiai.aaf.module.knowledge;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import com.xuejiai.aaf.framework.crud.resource.CrudResourceDefinitionProvider;
import com.xuejiai.aaf.framework.crud.resource.CrudResourceDefinitions;
import com.xuejiai.aaf.module.knowledge.controller.KnowledgeEntityRowController;
import com.xuejiai.aaf.module.knowledge.controller.KnowledgeEntityTypeController;
import com.xuejiai.aaf.module.knowledge.controller.KnowledgeFactRowController;
import com.xuejiai.aaf.module.knowledge.controller.KnowledgeOntologyBackfillController;
import com.xuejiai.aaf.module.knowledge.controller.KnowledgeOntologyCandidateController;
import com.xuejiai.aaf.module.knowledge.controller.KnowledgeOntologyProposalController;
import com.xuejiai.aaf.module.knowledge.controller.KnowledgeOntologyVersionController;
import com.xuejiai.aaf.module.knowledge.controller.KnowledgeRelationTypeController;

/** 知识库本体后台 CRUD 资源注册（AAF-122 #12215）。 */
@Configuration(proxyBeanMethods = false)
public class KnowledgeOntologyCrudConfiguration {

    @Bean
    CrudResourceDefinitionProvider<?> knowledgeOntologyVersionResource() {
        return CrudResourceDefinitions.bindCrud(
                KnowledgeOntologyResources.VERSION, KnowledgeOntologyVersionController.class);
    }

    @Bean
    CrudResourceDefinitionProvider<?> knowledgeEntityTypeResource() {
        return CrudResourceDefinitions.bindCrud(
                KnowledgeOntologyResources.ENTITY_TYPE, KnowledgeEntityTypeController.class);
    }

    @Bean
    CrudResourceDefinitionProvider<?> knowledgeRelationTypeResource() {
        return CrudResourceDefinitions.bindCrud(
                KnowledgeOntologyResources.RELATION_TYPE, KnowledgeRelationTypeController.class);
    }

    @Bean
    CrudResourceDefinitionProvider<?> knowledgeOntologyCandidateResource() {
        return CrudResourceDefinitions.bindCrud(
                KnowledgeOntologyResources.CANDIDATE, KnowledgeOntologyCandidateController.class);
    }

    @Bean
    CrudResourceDefinitionProvider<?> knowledgeOntologyProposalResource() {
        return CrudResourceDefinitions.bindCrud(
                KnowledgeOntologyResources.PROPOSAL, KnowledgeOntologyProposalController.class);
    }

    @Bean
    CrudResourceDefinitionProvider<?> knowledgeOntologyBackfillResource() {
        return CrudResourceDefinitions.bindCrud(
                KnowledgeOntologyResources.BACKFILL, KnowledgeOntologyBackfillController.class);
    }

    @Bean
    CrudResourceDefinitionProvider<?> knowledgeEntityResource() {
        return CrudResourceDefinitions.bindCrud(
                KnowledgeOntologyResources.ENTITY, KnowledgeEntityRowController.class);
    }

    @Bean
    CrudResourceDefinitionProvider<?> knowledgeFactResource() {
        return CrudResourceDefinitions.bindCrud(
                KnowledgeOntologyResources.FACT, KnowledgeFactRowController.class);
    }
}
